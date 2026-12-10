package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.invoice.entity.BillingJobRun;
import com.pgmanagement.saas.modules.invoice.repository.BillingJobRunRepository;
import com.pgmanagement.saas.modules.invoice.service.RentAutomationService;
import com.pgmanagement.saas.modules.notification.repository.NotificationRepository;
import com.pgmanagement.saas.modules.notification.service.AutomatedNotificationService;
import com.pgmanagement.saas.modules.owner.entity.GatewayKycStatus;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.gateway.EasebuzzHashUtil;
import com.pgmanagement.saas.modules.payment.gateway.EasebuzzHttpClient;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = {
        "app.billing.automation.enabled=true",
        "app.billing.automation.run-on-startup=true"
})
class AutomatedNotificationAndDashboardIntegrationTest extends AbstractIntegrationTest {

    private static final String TEST_KEY = "TEST_EASEBUZZ_KEY";
    private static final String TEST_SALT = "TEST_EASEBUZZ_SALT";
    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");

    @Autowired
    private AutomatedNotificationService automatedNotificationService;

    @Autowired
    private RentAutomationService rentAutomationService;

    @Autowired
    private BillingJobRunRepository billingJobRunRepository;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private OwnerProfileRepository ownerProfileRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private EntityManager entityManager;

    @MockBean
    private EasebuzzHttpClient easebuzzHttpClient;

    @Test
    void dueOverdueSevenDayCadencePreferencesAndRestartCatchUpAreStrictlyDeduplicated() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        String propId = createProperty(owner1, "Cadence PG", "Bengaluru", 10, 2, 0);
        String roomId = createRoom(owner1, propId, "201", 2, "SINGLE", 10000);
        String bed1Id = addBed(owner1, roomId, "201-A");
        String bed2Id = addBed(owner1, roomId, "201-B");

        JsonNode res1 = onboardResident(owner1, "+919844000001", "Asha Cadence");
        JsonNode res2 = onboardResident(owner1, "+919844000002", "Bala OptOut");
        String booking1Id = createBooking(owner1, res1.path("userId").asText(), bed1Id, 10000);
        String booking2Id = createBooking(owner1, res2.path("userId").asText(), bed2Id, 10000);

        AuthSession res1Session = authenticateWithFirebase("uid-asha", "+919844000001", null, null, null);
        AuthSession res2Session = authenticateWithFirebase("uid-bala", "+919844000002", null, null, null);

        // Resident 2 disables due reminders via preferences API
        mockMvc.perform(put("/notifications/preferences")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dueRemindersEnabled\":false,\"overdueRemindersEnabled\":true,\"overdueRepeatDays\":7}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.dueRemindersEnabled", is(false)));

        LocalDate today = LocalDate.now(INDIA_ZONE);
        LocalDate dueDate = today.plusDays(10);
        LocalDate billingMonth = dueDate.withDayOfMonth(1);

        createManualInvoice(owner1, booking1Id, billingMonth, dueDate);
        createManualInvoice(owner1, booking2Id, billingMonth, dueDate);

        UUID res1Id = UUID.fromString(res1.path("userId").asText());
        UUID res2Id = UUID.fromString(res2.path("userId").asText());
        long baselineRes1 = notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size();
        long baselineRes2 = notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res2Id).size();

        // 1. Two days before due date -> res1 notified once; res2 opted out -> 0
        automatedNotificationService.runDueAndOverdueReminders(dueDate.minusDays(2));
        automatedNotificationService.runDueAndOverdueReminders(dueDate.minusDays(1));
        assertEquals(baselineRes1 + 1, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());
        assertEquals(baselineRes2, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res2Id).size());

        // 2. Due date -> res1 receives due-today notification once
        automatedNotificationService.runDueAndOverdueReminders(dueDate);
        automatedNotificationService.runDueAndOverdueReminders(dueDate.plusDays(1));
        assertEquals(baselineRes1 + 2, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());

        // 3. Past grace period (dueDate + 2 + 1 = overdueStart) -> initial overdue sent once
        LocalDate overdueStart = dueDate.plusDays(3);
        automatedNotificationService.runDueAndOverdueReminders(overdueStart);
        automatedNotificationService.runDueAndOverdueReminders(overdueStart.plusDays(4));
        assertEquals(baselineRes1 + 3, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());
        assertEquals(baselineRes2 + 1, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res2Id).size());

        // 4. 7-day cadence & backend restart catch-up (+8 days lands in same cycle 1 -> no duplicate!)
        automatedNotificationService.runDueAndOverdueReminders(overdueStart.plusDays(7));
        automatedNotificationService.runDueAndOverdueReminders(overdueStart.plusDays(8));
        assertEquals(baselineRes1 + 4, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());

        // 5. Cycle 2 at +14 days
        automatedNotificationService.runDueAndOverdueReminders(overdueStart.plusDays(14));
        assertEquals(baselineRes1 + 5, notificationRepository.findAllByRecipientIdOrderByCreatedAtDesc(res1Id).size());
    }

    @Test
    void paymentSuccessExceptionsOwnerDashboardMetricsAndMultiOwnerIsolationWorkEndToEnd() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        AuthSession owner2 = authenticateAllowlistedOwnerTwo();

        String propId = createProperty(owner1, "AutoOps PG", "Bengaluru", 25, 3, 0);
        String roomId = createRoom(owner1, propId, "301", 3, "DOUBLE", 11000);
        String bed1Id = addBed(owner1, roomId, "301-A");
        String bed2Id = addBed(owner1, roomId, "301-B");
        String bed3Id = addBed(owner1, roomId, "301-C");

        // Configure owner1 KYC as REJECTED first to test onboarding exception alert & dashboard surfacing
        mockMvc.perform(put("/owners/me")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"businessName\":\"AutoOps PG Holdings\"}"))
                .andExpect(status().isOk());
        OwnerProfile op = ownerProfileRepository.findByUserId(UUID.fromString(owner1.userId())).orElseThrow();
        op.setGatewayKycStatus(GatewayKycStatus.REJECTED);
        ownerProfileRepository.save(op);

        JsonNode res1 = onboardResident(owner1, "+919844000011", "Divya Success");
        JsonNode res2 = onboardResident(owner1, "+919844000012", "Karan Fail");
        JsonNode res3 = onboardResident(owner1, "+919844000013", "Nikhil Upcoming");

        String b1 = createBooking(owner1, res1.path("userId").asText(), bed1Id, 11000);
        String b2 = createBooking(owner1, res2.path("userId").asText(), bed2Id, 11000);
        String b3 = createBooking(owner1, res3.path("userId").asText(), bed3Id, 11000);

        AuthSession s1 = authenticateWithFirebase("uid-divya", "+919844000011", null, null, null);
        AuthSession s2 = authenticateWithFirebase("uid-karan", "+919844000012", null, null, null);

        LocalDate today = LocalDate.now(INDIA_ZONE);
        LocalDate upcomingDue = today.plusDays(12);
        String inv1Id = createManualInvoice(owner1, b1, today.withDayOfMonth(1), upcomingDue);
        String inv2Id = createManualInvoice(owner1, b2, today.withDayOfMonth(1), upcomingDue);
        createManualInvoice(owner1, b3, today.withDayOfMonth(1), upcomingDue);

        // Fix KYC back to APPROVED before initiating gateway orders, after verifying onboarding sweep
        int onboardingSent = automatedNotificationService.checkOwnerOnboardingExceptions(today);
        assertEquals(1, onboardingSent);
        assertEquals(0, automatedNotificationService.checkOwnerOnboardingExceptions(today));
        op.setGatewayKycStatus(GatewayKycStatus.APPROVED);
        ownerProfileRepository.save(op);

        long ownerNotifsBeforeSuccess = notificationRepository
                .findAllByRecipientIdOrderByCreatedAtDesc(UUID.fromString(owner1.userId()))
                .size();

        when(easebuzzHttpClient.postForm(contains("/payment/initiateLink"), anyMap()))
                .thenReturn("{\"status\":1,\"data\":\"EBZ_STAGE3_1\"}", "{\"status\":1,\"data\":\"EBZ_STAGE3_2\"}");

        // 1. Order 1 succeeds via webhook -> Resident notified; Owner NOT spammed for routine payment
        MvcResult o1Res = mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + s1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", inv1Id,
                                "paymentMethod", "UPI",
                                "idempotencyKey", "idem-stage3-success"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String order1Id = extractData(o1Res).path("id").asText();
        String txn1Id = extractData(o1Res).path("merchantTxnId").asText();

        Map<String, String> webhook = new LinkedHashMap<>();
        webhook.put("key", TEST_KEY);
        webhook.put("txnid", txn1Id);
        webhook.put("amount", "11000.00");
        webhook.put("productinfo", "StayLedger Rent");
        webhook.put("firstname", "Divya Success");
        webhook.put("email", "divya@example.com");
        webhook.put("udf1", order1Id);
        webhook.put("udf2", inv1Id);
        webhook.put("udf3", owner1.userId());
        webhook.put("status", "success");
        webhook.put("easepayid", "EBZ_S3_PAY_1");
        webhook.put("bank_ref_num", "UTR_S3_1122");
        webhook.put("mode", "UPI");
        webhook.put("hash", EasebuzzHashUtil.generateReverseHash(webhook, TEST_SALT));

        var whReq = post("/payments/gateway/webhooks/easebuzz").contentType(MediaType.APPLICATION_FORM_URLENCODED);
        webhook.forEach(whReq::param);
        mockMvc.perform(whReq).andExpect(status().isOk());

        long ownerNotifsAfterSuccess = notificationRepository
                .findAllByRecipientIdOrderByCreatedAtDesc(UUID.fromString(owner1.userId()))
                .size();
        assertEquals(ownerNotifsBeforeSuccess, ownerNotifsAfterSuccess);

        // Resident received Payment Received notification
        assertTrue(notificationRepository
                .findAllByRecipientIdOrderByCreatedAtDesc(UUID.fromString(res1.path("userId").asText()))
                .stream()
                .anyMatch(n -> "GATEWAY_PAYMENT_SUCCESS".equals(n.getTargetType())));

        // 2. Order 2 starts PENDING (prolonged >30m check), fails reconciliation first, then fails at gateway
        MvcResult o2Res = mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + s2.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", inv2Id,
                                "paymentMethod", "CREDIT_CARD",
                                "idempotencyKey", "idem-stage3-fail"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String order2Id = extractData(o2Res).path("id").asText();
        String txn2Id = extractData(o2Res).path("merchantTxnId").asText();

        // Backdate created_at by 45 minutes in DB to simulate prolonged stuck pending order
        entityManager.flush();
        jdbcTemplate.update(
                "UPDATE payment_orders SET created_at = ? WHERE id = ?",
                Timestamp.from(Instant.now().minus(45, ChronoUnit.MINUTES)),
                UUID.fromString(order2Id));
        entityManager.clear();

        AutomatedNotificationService.NotificationSweepResult sweep =
                automatedNotificationService.checkProlongedPendingOrders(Instant.now());
        assertEquals(1, sweep.residentNotificationsSent());
        assertEquals(1, sweep.ownerAlertsSent());
        AutomatedNotificationService.NotificationSweepResult dupSweep =
                automatedNotificationService.checkProlongedPendingOrders(Instant.now());
        assertEquals(0, dupSweep.residentNotificationsSent());
        assertEquals(0, dupSweep.ownerAlertsSent());

        // Reconciliation failure triggers Owner exception alert
        when(easebuzzHttpClient.postForm(contains("/transaction/v2.1/retrieve"), anyMap()))
                .thenThrow(new RuntimeException("Easebuzz timeout"));
        mockMvc.perform(post("/payments/gateway/reconcile")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk());

        assertTrue(notificationRepository
                .findAllByRecipientIdOrderByCreatedAtDesc(UUID.fromString(owner1.userId()))
                .stream()
                .anyMatch(n -> "OWNER_EXCEPTION_RECONCILE_FAILED".equals(n.getTargetType())));

        // Gateway sync returns failed -> both Resident & Owner get failed alerts
        when(easebuzzHttpClient.postForm(contains("/transaction/v2.1/retrieve"), anyMap()))
                .thenReturn("{\"status\":true,\"msg\":[{\"txnid\":\"" + txn2Id + "\",\"status\":\"failed\",\"error_Message\":\"Issuer declined\"}]}");
        mockMvc.perform(post("/payments/gateway/orders/" + order2Id + "/sync")
                        .header("Authorization", "Bearer " + s2.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("FAILED")));

        assertTrue(notificationRepository
                .findAllByRecipientIdOrderByCreatedAtDesc(UUID.fromString(owner1.userId()))
                .stream()
                .anyMatch(n -> "OWNER_EXCEPTION_PAYMENT_FAILED".equals(n.getTargetType())));

        // Restart catch-up hook runs cleanly without errors
        automatedNotificationService.onApplicationReady();

        // 3. Automated Owner Dashboard exposes complete financial, doc, upcoming due, and exception telemetry
        MvcResult dashRes = mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paidResidentsCount", is(1)))
                .andExpect(jsonPath("$.data.pendingResidentsCount", is(2)))
                .andExpect(jsonPath("$.data.successfulPaymentsCount", is(1)))
                .andExpect(jsonPath("$.data.failedPaymentsCount", is(1)))
                .andExpect(jsonPath("$.data.generatedInvoiceDocumentsCount", is(1)))
                .andExpect(jsonPath("$.data.generatedReceiptDocumentsCount", is(1)))
                .andExpect(jsonPath("$.data.upcomingDueDates", hasSize(2)))
                .andExpect(jsonPath("$.data.recentPayments", hasSize(1)))
                .andExpect(jsonPath("$.data.recentDocuments", hasSize(2)))
                .andExpect(jsonPath("$.data.gatewayExceptions", hasSize(1)))
                .andExpect(jsonPath("$.data.exceptionsCount", is(1)))
                .andReturn();
        JsonNode dash = extractData(dashRes);
        assertEquals(0, new BigDecimal("33000").compareTo(new BigDecimal(dash.path("expectedMonthlyRent").asText())));
        assertEquals(0, new BigDecimal("11000").compareTo(new BigDecimal(dash.path("collectedThisMonth").asText())));
        assertEquals(0, new BigDecimal("22000").compareTo(new BigDecimal(dash.path("pendingRentTotal").asText())));

        // 4. Multi-owner isolation: Owner 2 sees zero data from Owner 1
        MvcResult dash2Res = mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.upcomingDueDates", hasSize(0)))
                .andExpect(jsonPath("$.data.recentPayments", hasSize(0)))
                .andExpect(jsonPath("$.data.recentDocuments", hasSize(0)))
                .andExpect(jsonPath("$.data.gatewayExceptions", hasSize(0)))
                .andReturn();
        JsonNode dash2 = extractData(dash2Res);
        assertEquals(0, BigDecimal.ZERO.compareTo(new BigDecimal(dash2.path("expectedMonthlyRent").asText())));
        assertEquals(0, BigDecimal.ZERO.compareTo(new BigDecimal(dash2.path("collectedThisMonth").asText())));

        assertFalse(notificationRepository
                .findAllByRecipientIdOrderByCreatedAtDesc(UUID.fromString(owner2.userId()))
                .stream()
                .anyMatch(n -> "OWNER_EXCEPTION_PAYMENT_FAILED".equals(n.getTargetType())));
    }

    @Test
    void automatedBillingStatusIsOwnerIsolatedBlocksResidentsAndSanitizesFailures() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        AuthSession owner2 = authenticateAllowlistedOwnerTwo();

        String prop1 = createProperty(owner1, "Telemetry PG 1", "Bengaluru", 1, 2, 300);
        String room1 = createRoom(owner1, prop1, "101", 1, "SINGLE", 10000);
        String bed1 = addBed(owner1, room1, "101-A");
        JsonNode res1 = onboardResident(owner1, "+919844000081", "Tenant One");
        createBooking(owner1, res1.path("userId").asText(), bed1, 10000);
        AuthSession res1Session = authenticateWithFirebase("uid-t1", "+919844000081", null, null, null);

        String prop2 = createProperty(owner2, "Telemetry PG 2", "Pune", 1, 2, 0);
        String room2 = createRoom(owner2, prop2, "201", 2, "SINGLE", 9000);
        String bed2 = addBed(owner2, room2, "201-A");
        JsonNode res2 = onboardResident(owner2, "+919844000082", "Tenant Two");
        createBooking(owner2, res2.path("userId").asText(), bed2, 9000);

        // Residents cannot access /owners/dashboard
        mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isForbidden());

        // Trigger automated monthly cycle for next month so both owners get 1 automated invoice in the SAME BillingJobRun
        LocalDate futureMonth = LocalDate.now(INDIA_ZONE).plusMonths(1).withDayOfMonth(1);
        rentAutomationService.runAutomatedBillingCycle("SCHEDULER", futureMonth);

        MvcResult o1Dash = mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.automatedBillingStatus.triggerSource", is("SCHEDULER")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.status", is("SUCCESS")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.invoicesGeneratedCount", is(1)))
                .andExpect(jsonPath("$.data.automatedBillingStatus.lateFeesAppliedCount", is(0)))
                .andReturn();
        assertFalse(extractData(o1Dash).path("automatedBillingStatus").path("lastRunAt").asText().isBlank());

        // Even though the global BillingJobRun created 2 invoices total (1 per owner), Owner 2 only sees 1 (own tenant)
        mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.automatedBillingStatus.triggerSource", is("SCHEDULER")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.status", is("SUCCESS")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.invoicesGeneratedCount", is(1)))
                .andExpect(jsonPath("$.data.automatedBillingStatus.lateFeesAppliedCount", is(0)));

        // Persist a FAILED BillingJobRun containing a UUID and verify failureMessage is sanitized & exposed cleanly
        String leakedUuid = "11111111-2222-3333-4444-555555555555";
        billingJobRunRepository.save(BillingJobRun.builder()
                .jobName("AUTOMATED_RENT_BILLING")
                .triggerSource("SCHEDULER")
                .billingMonth(futureMonth)
                .status("FAILED")
                .errorMessage("Database lock timeout for booking " + leakedUuid)
                .startedAt(Instant.now().plusSeconds(5))
                .completedAt(Instant.now().plusSeconds(6))
                .build());

        MvcResult failedDash = mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.automatedBillingStatus.status", is("FAILED")))
                .andExpect(jsonPath("$.data.automatedBillingStatus.invoicesGeneratedCount", is(0)))
                .andReturn();
        String msg = extractData(failedDash).path("automatedBillingStatus").path("failureMessage").asText();
        assertFalse(msg.contains(leakedUuid));
        assertTrue(msg.contains("[id]"));
    }

    private String createManualInvoice(AuthSession owner, String bookingId, LocalDate billingMonth, LocalDate dueDate)
            throws Exception {
        return extractId(mockMvc.perform(post("/invoices")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "bookingId", bookingId,
                                "billingMonth", billingMonth.toString(),
                                "utilityCharges", 0,
                                "penaltyFee", 0,
                                "dueDate", dueDate.toString()
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String createProperty(
            AuthSession owner, String name, String city, int billingDay, int graceDays, int lateFee) throws Exception {
        return extractId(mockMvc.perform(post("/properties")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", name,
                                "propertyType", "CO_LIVING",
                                "addressLine1", "10 Auto Ops Ave",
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

    private String createBooking(AuthSession owner, String residentUserId, String bedId, int rent) throws Exception {
        return extractId(mockMvc.perform(post("/bookings")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "residentId", residentUserId,
                                "bedId", bedId,
                                "checkInDate", LocalDate.now(INDIA_ZONE).toString(),
                                "agreedMonthlyRent", rent,
                                "securityDepositAmount", rent * 2,
                                "depositStatus", "PAID"
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }
}
