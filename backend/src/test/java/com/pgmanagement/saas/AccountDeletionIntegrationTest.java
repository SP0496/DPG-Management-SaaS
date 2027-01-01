package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.auth.repository.RefreshTokenRepository;
import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.booking.entity.DepositStatus;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.notification.entity.DevicePlatform;
import com.pgmanagement.saas.modules.notification.entity.DeviceToken;
import com.pgmanagement.saas.modules.notification.repository.DeviceTokenRepository;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.entity.PaymentMethod;
import com.pgmanagement.saas.modules.payment.entity.PaymentSubmission;
import com.pgmanagement.saas.modules.payment.entity.PaymentSubmissionStatus;
import com.pgmanagement.saas.modules.payment.repository.PaymentSubmissionRepository;
import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.resident.repository.ResidentProfileRepository;
import com.pgmanagement.saas.modules.users.entity.AccountDeletionAuditLog;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.AccountDeletionAuditLogRepository;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AccountDeletionIntegrationTest extends AbstractIntegrationTest {

    @Autowired private UserRepository userRepository;
    @Autowired private ResidentProfileRepository residentProfileRepository;
    @Autowired private OwnerProfileRepository ownerProfileRepository;
    @Autowired private DeviceTokenRepository deviceTokenRepository;
    @Autowired private RefreshTokenRepository refreshTokenRepository;
    @Autowired private AccountDeletionAuditLogRepository auditLogRepository;
    @Autowired private BookingRepository bookingRepository;
    @Autowired private InvoiceRepository invoiceRepository;
    @Autowired private PaymentSubmissionRepository paymentSubmissionRepository;
    @Autowired private EntityManager entityManager;

    @Test
    void unauthenticatedDeleteReturns401() throws Exception {
        mockMvc.perform(delete("/users/me"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void residentBlockedWhenBookingIsActive() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String propId = createProperty(owner, "Stay Block PG");
        String roomId = createRoom(owner, propId, "101");
        String bedId = addBed(owner, roomId, "101-A");
        JsonNode resProfile = onboardResident(owner, "+919876540001", "Active Resident");
        String residentUserId = resProfile.path("userId").asText();
        createBooking(owner, residentUserId, bedId, 10000);

        AuthSession resident = authenticateEstablishedResident("uid-res-active", "+919876540001", "Active Resident");

        mockMvc.perform(delete("/users/me")
                        .header("Authorization", "Bearer " + resident.accessToken()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("active, notice-given, or pending")));
    }

    @Test
    void residentBlockedWhenInvoiceUnpaidOrPendingSubmission() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String propId = createProperty(owner, "Invoice Block PG");
        String roomId = createRoom(owner, propId, "102");
        String bedId = addBed(owner, roomId, "102-A");
        JsonNode resProfile = onboardResident(owner, "+919876540002", "Dues Resident");
        String residentUserId = resProfile.path("userId").asText();
        String bookingId = createBooking(owner, residentUserId, bedId, 9000);

        // Mark booking checked-out & settled so only invoice/submission guardrails fire
        Booking booking = bookingRepository.findById(UUID.fromString(bookingId)).orElseThrow();
        booking.setStatus(BookingStatus.CHECKED_OUT);
        booking.setDepositStatus(DepositStatus.REFUNDED);
        booking.setSettlementRecorded(true);
        booking.setRefundPaise(0L);
        booking.setAdditionalDuePaise(0L);
        bookingRepository.saveAndFlush(booking);

        RentInvoice invoice = RentInvoice.builder()
                .ownerId(UUID.fromString(owner.userId()))
                .propertyId(UUID.fromString(propId))
                .residentId(UUID.fromString(residentUserId))
                .bookingId(UUID.fromString(bookingId))
                .invoiceNumber("INV-DEL-001")
                .billingMonth(LocalDate.now().withDayOfMonth(1))
                .baseRent(BigDecimal.valueOf(9000))
                .totalAmount(BigDecimal.valueOf(9000))
                .paidAmount(BigDecimal.ZERO)
                .status(InvoiceStatus.ISSUED)
                .dueDate(LocalDate.now().plusDays(5))
                .build();
        invoice = invoiceRepository.saveAndFlush(invoice);

        AuthSession resident = authenticateEstablishedResident("uid-res-dues", "+919876540002", "Dues Resident");

        mockMvc.perform(delete("/users/me")
                        .header("Authorization", "Bearer " + resident.accessToken()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("unpaid rent invoices")));

        // Mark invoice PAID, then add PENDING_VERIFICATION manual submission
        invoice.setPaidAmount(BigDecimal.valueOf(9000));
        invoice.setStatus(InvoiceStatus.PAID);
        invoiceRepository.saveAndFlush(invoice);

        PaymentSubmission submission = PaymentSubmission.builder()
                .ownerId(UUID.fromString(owner.userId()))
                .propertyId(UUID.fromString(propId))
                .residentId(UUID.fromString(residentUserId))
                .invoiceId(invoice.getId())
                .idempotencyKey("sub-del-001")
                .paymentMethod(PaymentMethod.UPI_MANUAL)
                .amountPaise(900000L)
                .utrReference("UTR1234567890")
                .normalizedUtr("UTR1234567890")
                .paymentDate(LocalDate.now())
                .status(PaymentSubmissionStatus.PENDING_VERIFICATION)
                .submittedAt(Instant.now())
                .build();
        paymentSubmissionRepository.saveAndFlush(submission);

        mockMvc.perform(delete("/users/me")
                        .header("Authorization", "Bearer " + resident.accessToken()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("awaiting owner verification")));
    }

    @Test
    void ownerBlockedWhenActiveResidentBookingExists() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String propId = createProperty(owner, "Owner Block PG");
        String roomId = createRoom(owner, propId, "201");
        String bedId = addBed(owner, roomId, "201-A");
        JsonNode resProfile = onboardResident(owner, "+919876540003", "Staying Resident");
        createBooking(owner, resProfile.path("userId").asText(), bedId, 11000);

        mockMvc.perform(delete("/users/me")
                        .header("Authorization", "Bearer " + owner.accessToken()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("resident bookings")));
    }

    @Test
    void residentHappyPathAnonymizesRevokesTokensAndRejectsSubsequentJwt() throws Exception {
        AuthSession resident = authenticateEstablishedResident("uid-res-clean", "+919876540004", "Clean Resident");
        UUID residentId = UUID.fromString(resident.userId());

        ResidentProfile profile = residentProfileRepository.findByUserId(residentId).orElseGet(() ->
                ResidentProfile.builder().userId(residentId).build());
        profile.setEmergencyContactName("Mom");
        profile.setEmergencyContactPhone("+919876540099");
        profile.setPermanentAddress("42 Park Street, Pune");
        profile.setIdProofType("AADHAAR");
        profile.setIdProofLast4("4321");
        profile.setOccupation("Designer");
        profile.setKycVerified(true);
        residentProfileRepository.saveAndFlush(profile);

        deviceTokenRepository.saveAndFlush(DeviceToken.builder()
                .userId(residentId)
                .token("fcm-res-token-001")
                .platform(DevicePlatform.ANDROID)
                .active(true)
                .createdAt(Instant.now())
                .build());

        mockMvc.perform(delete("/users/me")
                        .header("Authorization", "Bearer " + resident.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "Relocating"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        entityManager.flush();
        entityManager.clear();

        User deletedUser = userRepository.findById(residentId).orElseThrow();
        assertThat(deletedUser.getPhone()).matches("^del_[0-9a-f]{16}$").hasSize(20);
        assertThat(deletedUser.getEmail()).isNull();
        assertThat(deletedUser.getPasswordHash()).isNull();
        assertThat(deletedUser.getFirebaseUid()).isNull();
        assertThat(deletedUser.getFullName()).isEqualTo("Deleted User");
        assertThat(deletedUser.isActive()).isFalse();
        assertThat(deletedUser.isAccountNonLocked()).isFalse();
        assertThat(deletedUser.getDeletedAt()).isNotNull();
        assertThat(deletedUser.getDeletionReason()).isEqualTo("Relocating");

        ResidentProfile clearedProfile = residentProfileRepository.findByUserId(residentId).orElseThrow();
        assertThat(clearedProfile.getEmergencyContactName()).isNull();
        assertThat(clearedProfile.getEmergencyContactPhone()).isNull();
        assertThat(clearedProfile.getPermanentAddress()).isNull();
        assertThat(clearedProfile.getIdProofType()).isNull();
        assertThat(clearedProfile.getIdProofLast4()).isNull();
        assertThat(clearedProfile.getOccupation()).isNull();
        assertThat(clearedProfile.isKycVerified()).isFalse();

        assertThat(deviceTokenRepository.findAllByUserIdAndActiveTrue(residentId)).isEmpty();
        assertThat(refreshTokenRepository.findAll().stream()
                .filter(rt -> rt.getUserId().equals(residentId))
                .allMatch(rt -> rt.isRevoked())).isTrue();

        List<AccountDeletionAuditLog> logs = auditLogRepository.findAllByUserId(residentId);
        assertThat(logs).hasSize(1);
        assertThat(logs.get(0).getRole().name()).isEqualTo("RESIDENT");
        assertThat(logs.get(0).getDeletionReason()).isEqualTo("Relocating");

        // Subsequent requests with old access JWT and refresh token must return 401
        mockMvc.perform(get("/users/me")
                        .header("Authorization", "Bearer " + resident.accessToken()))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/auth/token/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("refreshToken", resident.refreshToken()))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void ownerHappyPathAnonymizesProfileAndRejectsSubsequentJwt() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerTwo();
        UUID ownerId = UUID.fromString(owner.userId());

        OwnerProfile profile = ownerProfileRepository.findByUserId(ownerId).orElseThrow();
        profile.setBusinessName("Private Test PG");
        profile.setGstNumber("29ABCDE1234F1Z5");
        profile.setPanNumber("ABCDE1234F");
        profile.setSupportPhone("+919800009999");
        profile.setSupportEmail("support@privatepg.example");
        profile.setAddress("12 MG Road");
        profile.setCity("Bengaluru");
        profile.setState("Karnataka");
        profile.setPostalCode("560001");
        profile.setUpiId("owner@okicici");
        profile.setUpiPayeeName("Owner Payee");
        profile.setBankAccountHolder("Owner Holder");
        profile.setBankName("ICICI");
        profile.setBankAccountNumber("9876543210");
        profile.setBankIfscCode("ICIC0001234");
        ownerProfileRepository.saveAndFlush(profile);

        // Add a settled CHECKED_OUT booking to confirm ledger retention
        String propId = createProperty(owner, "Settled PG");
        String roomId = createRoom(owner, propId, "301");
        String bedId = addBed(owner, roomId, "301-A");
        JsonNode res = onboardResident(owner, "+919876540005", "Former Resident");
        String bookingId = createBooking(owner, res.path("userId").asText(), bedId, 8000);
        Booking settledBooking = bookingRepository.findById(UUID.fromString(bookingId)).orElseThrow();
        settledBooking.setStatus(BookingStatus.CHECKED_OUT);
        settledBooking.setDepositStatus(DepositStatus.REFUNDED);
        settledBooking.setSettlementRecorded(true);
        settledBooking.setRefundPaise(0L);
        settledBooking.setAdditionalDuePaise(0L);
        bookingRepository.saveAndFlush(settledBooking);

        deviceTokenRepository.saveAndFlush(DeviceToken.builder()
                .userId(ownerId)
                .token("fcm-owner-token-001")
                .platform(DevicePlatform.ANDROID)
                .active(true)
                .createdAt(Instant.now())
                .build());

        mockMvc.perform(delete("/users/me")
                        .header("Authorization", "Bearer " + owner.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        entityManager.flush();
        entityManager.clear();

        User deletedOwner = userRepository.findById(ownerId).orElseThrow();
        assertThat(deletedOwner.getPhone()).matches("^del_[0-9a-f]{16}$").hasSize(20);
        assertThat(deletedOwner.getFullName()).isEqualTo("Deleted User");
        assertThat(deletedOwner.isActive()).isFalse();

        OwnerProfile cleared = ownerProfileRepository.findByUserId(ownerId).orElseThrow();
        assertThat(cleared.getBusinessName()).isEqualTo("Deleted PG Business");
        assertThat(cleared.getGstNumber()).isNull();
        assertThat(cleared.getPanNumber()).isNull();
        assertThat(cleared.getSupportPhone()).isNull();
        assertThat(cleared.getSupportEmail()).isNull();
        assertThat(cleared.getUpiId()).isNull();
        assertThat(cleared.getBankAccountNumber()).isNull();
        assertThat(cleared.getBankIfscCode()).isNull();

        // Settled booking preserved for accounting retention
        assertThat(bookingRepository.findById(UUID.fromString(bookingId))).isPresent();
        assertThat(deviceTokenRepository.findAllByUserIdAndActiveTrue(ownerId)).isEmpty();
        assertThat(auditLogRepository.findAllByUserId(ownerId)).hasSize(1);

        mockMvc.perform(get("/users/me")
                        .header("Authorization", "Bearer " + owner.accessToken()))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/auth/token/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("refreshToken", owner.refreshToken()))))
                .andExpect(status().isUnauthorized());
    }

    private String createProperty(AuthSession owner, String name) throws Exception {
        return extractId(mockMvc.perform(post("/properties")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", name,
                                "propertyType", "CO_LIVING",
                                "addressLine1", "100 Main Street",
                                "city", "Bengaluru",
                                "state", "Karnataka",
                                "postalCode", "560001",
                                "emergencyContact", "+919900001122",
                                "defaultBillingDay", 5,
                                "gracePeriodDays", 3,
                                "lateFeeAmount", 200
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String createRoom(AuthSession owner, String propertyId, String roomNumber) throws Exception {
        return extractId(mockMvc.perform(post("/rooms")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "propertyId", propertyId,
                                "roomNumber", roomNumber,
                                "floorNumber", 1,
                                "sharingType", "SINGLE",
                                "baseMonthlyRent", 10000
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
                                "checkInDate", LocalDate.now().toString(),
                                "agreedMonthlyRent", rent,
                                "securityDepositAmount", rent,
                                "depositStatus", "PAID"
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }
}
