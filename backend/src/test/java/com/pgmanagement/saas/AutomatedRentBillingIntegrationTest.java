package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.invoice.entity.BillingJobRun;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import com.pgmanagement.saas.modules.invoice.repository.BillingJobRunRepository;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.invoice.service.RentAutomationService;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentMethod;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.PaymentOrder;
import com.pgmanagement.saas.modules.payment.gateway.EasebuzzHttpClient;
import com.pgmanagement.saas.modules.payment.repository.PaymentOrderRepository;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = {
        "app.billing.automation.enabled=true",
        "app.billing.automation.create-on-booking=true",
        "app.billing.automation.run-on-startup=true",
        "app.billing.automation.auto-settle-on-checkout=true"
})
class AutomatedRentBillingIntegrationTest extends AbstractIntegrationTest {

    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");

    @Autowired
    private RentAutomationService rentAutomationService;

    @Autowired
    private InvoiceRepository invoiceRepository;

    @Autowired
    private BookingRepository bookingRepository;

    @Autowired
    private PaymentOrderRepository paymentOrderRepository;

    @Autowired
    private BillingJobRunRepository billingJobRunRepository;

    @MockBean
    private EasebuzzHttpClient easebuzzHttpClient;

    @Test
    void automatedBookingBillingStartupCatchUpProrationCheckoutAndOverdueLateFeeSafeGuards() throws Exception {
        // Booking creation bills the current month. Run catch-up after check-in but before grace ends.
        LocalDate billingDate = LocalDate.of(2026, 1, 15);
        try (var dates = mockStatic(LocalDate.class, CALLS_REAL_METHODS)) {
            dates.when(() -> LocalDate.now(INDIA_ZONE)).thenReturn(billingDate);
            verifyBillingLifecycle();
        }
    }

    private void verifyBillingLifecycle() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        AuthSession owner2 = authenticateAllowlistedOwnerTwo();

        String propId = createProperty(owner1, "StayLedger Auto PG", "Bengaluru", 1, 5, 300);
        String roomId = createRoom(owner1, propId, "101", 1, "DOUBLE", 9500);
        String bed1Id = addBed(owner1, roomId, "101-A");
        String bed2Id = addBed(owner1, roomId, "101-B");

        JsonNode res1 = onboardResident(owner1, "+919866000001", "Preethi Auto");
        JsonNode res2 = onboardResident(owner1, "+919866000002", "Arjun Auto");

        LocalDate today = LocalDate.now(INDIA_ZONE);
        LocalDate midMonthCheckIn = today.withDayOfMonth(Math.min(10, today.lengthOfMonth()));

        // 1. Booking creation immediately generates prorated first-month rent obligation
        String booking1Id = createBooking(owner1, res1.path("userId").asText(), bed1Id, 9500, midMonthCheckIn);

        List<RentInvoice> res1Invoices = invoiceRepository.findAllByResidentIdOrderByDueDateDesc(
                UUID.fromString(res1.path("userId").asText()));
        assertEquals(1, res1Invoices.size());
        RentInvoice firstInv = res1Invoices.get(0);
        assertEquals(InvoiceStatus.ISSUED, firstInv.getStatus());
        assertEquals(today.withDayOfMonth(1), firstInv.getBillingMonth());
        if (midMonthCheckIn.getDayOfMonth() > 1) {
            assertTrue(firstInv.isProrated());
            assertEquals(midMonthCheckIn, firstInv.getBillingPeriodStart());
            assertEquals(midMonthCheckIn.plusDays(3), firstInv.getDueDate());
        }

        // 2. Startup / Daily catch-up re-run is idempotent and creates zero duplicates
        BillingJobRun catchUpRun = rentAutomationService.runAutomatedBillingCycle("STARTUP", today);
        assertEquals(0, catchUpRun.getCreatedCount());
        assertTrue(catchUpRun.getSkippedCount() >= 1);
        assertFalse(billingJobRunRepository.findTop20ByOrderByStartedAtDesc().isEmpty());

        // Defer amount changes until Easebuzz confirms the checkout expired.
        AuthSession res1Session = authenticateEstablishedResident("uid-preethi-auto", "+919866000001", null);
        when(easebuzzHttpClient.postForm(contains("/payment/initiateLink"), anyMap()))
                .thenReturn("{\"status\":1,\"data\":\"EBZ_TEST_LATEFEE\"}");

        MvcResult orderRes = mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", firstInv.getId().toString(),
                                "paymentMethod", "UPI",
                                "idempotencyKey", "idem-stale-latefee-1"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status", is("PENDING")))
                .andReturn();
        String staleOrderId = extractData(orderRes).path("id").asText();

        long prePenaltyTotalPaise = firstInv.getTotalAmountPaise();
        LocalDate pastGraceDate = firstInv.getDueDate().plusDays(10);
        RentAutomationService.OverdueEvaluationResult overdueRes =
                rentAutomationService.evaluateOverdueAndLateFees(pastGraceDate);
        assertTrue(overdueRes.overdueCount() >= 1);
        assertEquals(0, overdueRes.lateFeeCount());
        assertEquals(prePenaltyTotalPaise, invoiceRepository.findById(firstInv.getId()).orElseThrow().getTotalAmountPaise());

        String staleTxnId = extractData(orderRes).path("merchantTxnId").asText();
        when(easebuzzHttpClient.postForm(contains("/transaction/v2.1/retrieve"), anyMap()))
                .thenReturn(objectMapper.writeValueAsString(Map.of("status", true, "msg", new Object[]{
                        Map.of("txnid", staleTxnId, "status", "expired")
                })));
        mockMvc.perform(get("/payments/gateway/orders/" + staleOrderId + "?sync=true")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("CANCELLED")));
        assertTrue(rentAutomationService.evaluateOverdueAndLateFees(pastGraceDate).lateFeeCount() >= 1);

        RentInvoice updatedOverdue = invoiceRepository.findById(firstInv.getId()).orElseThrow();
        assertEquals(InvoiceStatus.OVERDUE, updatedOverdue.getStatus());
        assertEquals(30_000L, updatedOverdue.getPenaltyFeePaise());
        assertEquals(prePenaltyTotalPaise + 30_000L, updatedOverdue.getTotalAmountPaise());
        assertNotNull(updatedOverdue.getLateFeeAppliedAt());

        PaymentOrder cancelledStale = paymentOrderRepository.findById(UUID.fromString(staleOrderId)).orElseThrow();
        assertEquals(GatewayPaymentStatus.CANCELLED, cancelledStale.getStatus());

        // Re-evaluating overdue never double-applies late fee
        RentAutomationService.OverdueEvaluationResult secondOverdueRun =
                rentAutomationService.evaluateOverdueAndLateFees(pastGraceDate.plusDays(3));
        assertEquals(0, secondOverdueRun.lateFeeCount());

        // 4. Subsequent recurring month bills full rent due on property.defaultBillingDay (day 1)
        LocalDate nextMonth = today.plusMonths(1).withDayOfMonth(1);
        BillingJobRun nextMonthRun = rentAutomationService.runAutomatedBillingCycle("SCHEDULED_DAILY", nextMonth);
        assertEquals(1, nextMonthRun.getCreatedCount());

        RentInvoice nextMonthInv = invoiceRepository
                .findByBookingIdAndBillingMonthAndStatusNot(
                        UUID.fromString(booking1Id), nextMonth, InvoiceStatus.CANCELLED)
                .orElseThrow();
        assertFalse(nextMonthInv.isProrated());
        assertEquals(0, new BigDecimal("9500.00").compareTo(nextMonthInv.getTotalAmount()));
        assertEquals(nextMonth.withDayOfMonth(1), nextMonthInv.getDueDate());

        // 5. Mid-month checkout adjusts unpaid invoice to final prorated rent, never modifying PAID history
        // First mark nextMonthInv as PAID to confirm historical paid records remain untouched
        nextMonthInv.setStatus(InvoiceStatus.PAID);
        nextMonthInv.setPaidAmount(nextMonthInv.getTotalAmount());
        nextMonthInv.setPaidAmountPaise(nextMonthInv.getTotalAmountPaise());
        invoiceRepository.save(nextMonthInv);
        long paidTotalBeforeCheckout = nextMonthInv.getTotalAmountPaise();

        // Book resident 2 from the 1st of month, then check out mid-month
        LocalDate monthStart = today.withDayOfMonth(1);
        String booking2Id = createBooking(owner1, res2.path("userId").asText(), bed2Id, 9500, monthStart);
        RentInvoice res2InitialInv = invoiceRepository
                .findByBookingIdAndBillingMonthAndStatusNot(
                        UUID.fromString(booking2Id), monthStart, InvoiceStatus.CANCELLED)
                .orElseThrow();
        assertFalse(res2InitialInv.isProrated());
        long res2InitialTotalPaise = res2InitialInv.getTotalAmountPaise();

        LocalDate midCheckOutDate = monthStart.plusDays(Math.min(14, today.lengthOfMonth() - 1));
        mockMvc.perform(patch("/bookings/" + booking2Id + "/checkout")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "actualCheckOutDate", midCheckOutDate.toString(),
                                "depositStatus", "REFUNDED"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("CHECKED_OUT")));

        RentInvoice res2FinalInv = invoiceRepository.findById(res2InitialInv.getId()).orElseThrow();
        assertTrue(res2FinalInv.isProrated());
        assertEquals(midCheckOutDate, res2FinalInv.getBillingPeriodEnd());
        assertTrue(res2FinalInv.getTotalAmountPaise() < res2InitialTotalPaise);

        // 6. Future billing cycle skips CHECKED_OUT and CANCELLED bookings
        Booking cancelledBooking = bookingRepository.findById(UUID.fromString(booking1Id)).orElseThrow();
        cancelledBooking.setStatus(BookingStatus.CANCELLED);
        bookingRepository.save(cancelledBooking);

        LocalDate twoMonthsAhead = today.plusMonths(2).withDayOfMonth(1);
        BillingJobRun closedSkipRun = rentAutomationService.runAutomatedBillingCycle("SCHEDULED_DAILY", twoMonthsAhead);
        assertEquals(0, closedSkipRun.getCreatedCount());

        // Paid historical invoice remains unchanged
        RentInvoice stillPaid = invoiceRepository.findById(nextMonthInv.getId()).orElseThrow();
        assertEquals(paidTotalBeforeCheckout, stillPaid.getTotalAmountPaise());
        assertEquals(InvoiceStatus.PAID, stillPaid.getStatus());

        // 7. Multi-owner isolation holds
        mockMvc.perform(get("/invoices")
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(0)));
    }

    @Test
    void databaseUniqueConstraintPreventsDuplicateActiveObligationForSameBookingAndMonth() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        String propId = createProperty(owner1, "Dup Guard PG", "Bengaluru", 1, 5, 0);
        String roomId = createRoom(owner1, propId, "102", 1, "SINGLE", 10000);
        String bedId = addBed(owner1, roomId, "102-A");
        JsonNode res = onboardResident(owner1, "+919866000099", "Dup Guard Resident");

        LocalDate today = LocalDate.now(INDIA_ZONE);
        createBooking(owner1, res.path("userId").asText(), bedId, 10000, today);
        RentInvoice firstInv = invoiceRepository
                .findAllByResidentIdOrderByDueDateDesc(UUID.fromString(res.path("userId").asText()))
                .get(0);

        assertThrows(DataIntegrityViolationException.class, () ->
                invoiceRepository.saveAndFlush(RentInvoice.builder()
                        .ownerId(firstInv.getOwnerId())
                        .propertyId(firstInv.getPropertyId())
                        .residentId(firstInv.getResidentId())
                        .bookingId(firstInv.getBookingId())
                        .invoiceNumber("INV-DUP-GUARD")
                        .billingMonth(firstInv.getBillingMonth())
                        .baseRent(firstInv.getBaseRent())
                        .totalAmount(firstInv.getTotalAmount())
                        .activeBillingKey(firstInv.getActiveBillingKey())
                        .status(InvoiceStatus.ISSUED)
                        .dueDate(firstInv.getDueDate())
                        .build()));
    }

    private String createProperty(
            AuthSession owner, String name, String city, int billingDay, int graceDays, int lateFee) throws Exception {
        return extractId(mockMvc.perform(post("/properties")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", name,
                                "propertyType", "CO_LIVING",
                                "addressLine1", "10 Auto Lane",
                                "city", city,
                                "state", "Karnataka",
                                "postalCode", "560001",
                                "emergencyContact", "+919900001122",
                                "defaultBillingDay", billingDay,
                                "gracePeriodDays", graceDays,
                                "lateFeeAmount", lateFee
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String createRoom(
            AuthSession owner, String propertyId, String roomNumber, int floor, String sharingType, int rent) throws Exception {
        return extractId(mockMvc.perform(post("/rooms")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "propertyId", propertyId,
                                "roomNumber", roomNumber,
                                "floorNumber", floor,
                                "sharingType", sharingType,
                                "baseMonthlyRent", rent
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String addBed(AuthSession owner, String roomId, String bedCode) throws Exception {
        return extractId(mockMvc.perform(post("/rooms/" + roomId + "/beds")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"bedCode\":\"" + bedCode + "\"}"))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private JsonNode onboardResident(AuthSession owner, String phone, String fullName) throws Exception {
        MvcResult res = mockMvc.perform(post("/residents")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phone", phone,
                                "fullName", fullName
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return extractData(res);
    }

    private String createBooking(
            AuthSession owner, String residentUserId, String bedId, int rent, LocalDate checkInDate) throws Exception {
        return extractId(mockMvc.perform(post("/bookings")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "residentId", residentUserId,
                                "bedId", bedId,
                                "checkInDate", checkInDate.toString(),
                                "agreedMonthlyRent", rent,
                                "securityDepositAmount", rent * 2,
                                "depositStatus", "PAID"
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }
}
