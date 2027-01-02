package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.auth.dto.request.OtpRequestDto;
import com.pgmanagement.saas.modules.auth.dto.request.OtpVerifyDto;
import com.pgmanagement.saas.modules.auth.dto.request.RefreshTokenRequest;
import com.pgmanagement.saas.modules.auth.otp.InMemoryOtpStorage;
import com.pgmanagement.saas.modules.auth.sms.MockSmsProvider;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.resident.repository.ResidentProfileRepository;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OtpAuthenticationIntegrationTest extends AbstractIntegrationTest {

    private static final List<String> TEST_PHONES = List.of(
            "+919876500001",
            "+919800000001",
            "+919800000003",
            "+919877665544",
            "+919877665599",
            "+919866554433",
            "+919866554422"
    );

    @Autowired
    private MockSmsProvider mockSmsProvider;

    @Autowired
    private InMemoryOtpStorage inMemoryOtpStorage;

    @Autowired(required = false)
    private StringRedisTemplate stringRedisTemplate;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private OwnerProfileRepository ownerProfileRepository;

    @Autowired
    private ResidentProfileRepository residentProfileRepository;

    @BeforeEach
    @AfterEach
    void resetOtpState() {
        mockSmsProvider.clear();
        inMemoryOtpStorage.clear();
        if (stringRedisTemplate != null) {
            try {
                for (String phone : TEST_PHONES) {
                    stringRedisTemplate.delete(List.of(
                            "otp:challenge:" + phone,
                            "otp:cooldown:" + phone
                    ));
                    Set<String> rateKeys = stringRedisTemplate.keys("otp:rate:phone:" + phone + ":*");
                    if (rateKeys != null && !rateKeys.isEmpty()) {
                        stringRedisTemplate.delete(rateKeys);
                    }
                }
            } catch (Exception ignored) {
                // Allow in-memory fallback tests to run if Redis is offline
            }
        }
    }

    @Test
    void registersApprovedOwnerEmailOnlyAfterPhoneVerification() throws Exception {
        String phone = "+919800000003";
        String email = "new-owner@example.com";
        var request = mockMvc.perform(post("/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", phone))))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(userRepository.findByPhone(phone)).isEmpty();
        assertThat(userRepository.findByEmailIgnoreCase(email)).isEmpty();

        mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phone", phone,
                                "challengeId", extractData(request).path("challengeId").asText(),
                                "otp", mockSmsProvider.getLastSentOtp(phone),
                                "fullName", "New Owner",
                                "registrationEmail", email))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.role", is("OWNER")))
                .andExpect(jsonPath("$.data.user.email", is(email)))
                .andExpect(jsonPath("$.data.newUser", is(true)));
        assertThat(userRepository.findByEmailIgnoreCase(email)).isPresent();
    }

    @Test
    void completeBackendOtpAuthenticationLifecycleAndImmediateLogoutRevocation() throws Exception {
        String residentPhone = "+919876500001";
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String profileId = extractId(mockMvc.perform(post("/residents")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", residentPhone, "fullName", "Aarav Sharma"))))
                .andExpect(status().isCreated()).andReturn());
        String invitation = createResidentInvitation(owner, profileId);
        assertThat(userRepository.findByPhone(residentPhone).orElseThrow().getLastLoginAt()).isNull();

        // 1. Request OTP
        OtpRequestDto requestDto = OtpRequestDto.builder()
                .phone(residentPhone)
                .fullName("Aarav Sharma")
                .build();

        MvcResult requestResult = mockMvc.perform(post("/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(requestDto)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)))
                .andExpect(jsonPath("$.data.phone", is(residentPhone)))
                .andReturn();

        JsonNode requestData = extractData(requestResult);
        String challengeId = requestData.path("challengeId").asText();
        assertThat(challengeId).isNotBlank();

        String sentOtp = mockSmsProvider.getLastSentOtp(residentPhone);
        assertThat(sentOtp).isNotNull().matches("^\\d{6}$");

        // 2. Reject incorrect OTP
        OtpVerifyDto invalidVerifyDto = OtpVerifyDto.builder()
                .phone(residentPhone)
                .otp("000000")
                .challengeId(challengeId)
                .build();

        mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidVerifyDto)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success", is(false)));

        // 3. Verify the invitation and OTP for the owner-provisioned account
        OtpVerifyDto validVerifyDto = OtpVerifyDto.builder()
                .phone(residentPhone)
                .otp(sentOtp)
                .challengeId(challengeId)
                .fullName("Aarav Sharma")
                .inviteCode(invitation)
                .build();

        MvcResult verifyResult = mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validVerifyDto)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)))
                .andExpect(jsonPath("$.data.user.role", is("RESIDENT")))
                .andExpect(jsonPath("$.data.user.phone", is(residentPhone)))
                .andExpect(jsonPath("$.data.user.fullName", is("Aarav Sharma")))
                .andExpect(jsonPath("$.data.newUser", is(false)))
                .andReturn();

        JsonNode authData = extractData(verifyResult);

        // 3b. Reusing the already-consumed OTP must be rejected
        mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validVerifyDto)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success", is(false)));
        String accessToken = authData.path("accessToken").asText();
        String refreshToken = authData.path("refreshToken").asText();
        assertThat(accessToken).isNotBlank();
        assertThat(refreshToken).isNotBlank();

        // 4. Authenticated request using issued access token
        mockMvc.perform(get("/auth/me")
                        .header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.phone", is(residentPhone)))
                .andExpect(jsonPath("$.data.role", is("RESIDENT")));

        // 5. Rotate token via POST /auth/token/refresh
        RefreshTokenRequest refreshDto = new RefreshTokenRequest();
        refreshDto.setRefreshToken(refreshToken);

        MvcResult refreshResult = mockMvc.perform(post("/auth/token/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(refreshDto)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)))
                .andReturn();

        JsonNode refreshedData = extractData(refreshResult);
        String newAccessToken = refreshedData.path("accessToken").asText();
        String newRefreshToken = refreshedData.path("refreshToken").asText();
        assertThat(newAccessToken).isNotBlank().isNotEqualTo(accessToken);
        assertThat(newRefreshToken).isNotBlank().isNotEqualTo(refreshToken);

        // 6. Old refresh token is revoked and cannot be reused
        mockMvc.perform(post("/auth/token/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(refreshDto)))
                .andExpect(status().isUnauthorized());

        // 7. Logout via POST /auth/logout with Bearer access token revokes BOTH refresh token AND access token JTI
        RefreshTokenRequest logoutDto = new RefreshTokenRequest();
        logoutDto.setRefreshToken(newRefreshToken);

        mockMvc.perform(post("/auth/logout")
                        .header("Authorization", "Bearer " + newAccessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(logoutDto)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)));

        // 8. Revoked access token is immediately rejected by JwtAuthenticationFilter
        mockMvc.perform(get("/auth/me")
                        .header("Authorization", "Bearer " + newAccessToken))
                .andExpect(status().isUnauthorized());

        // 9. Revoked refresh token cannot refresh after logout
        mockMvc.perform(post("/auth/token/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(logoutDto)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void allowlistedOwnerPhone_authenticatesAsOwnerAndInitializesProfile() throws Exception {
        String ownerPhone = "+919800000001"; // Present in application-test.yml owner-phones

        OtpRequestDto requestDto = OtpRequestDto.builder()
                .phone(ownerPhone)
                .fullName("Vikram PG Owner")
                .build();

        MvcResult requestResult = mockMvc.perform(post("/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(requestDto)))
                .andExpect(status().isOk())
                .andReturn();

        String challengeId = extractData(requestResult).path("challengeId").asText();
        String sentOtp = mockSmsProvider.getLastSentOtp(ownerPhone);

        OtpVerifyDto verifyDto = OtpVerifyDto.builder()
                .phone(ownerPhone)
                .otp(sentOtp)
                .challengeId(challengeId)
                .fullName("Vikram PG Owner")
                .build();

        MvcResult verifyResult = mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(verifyDto)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.role", is("OWNER")))
                .andExpect(jsonPath("$.data.user.phone", is(ownerPhone)))
                .andReturn();

        String ownerAccessToken = extractData(verifyResult).path("accessToken").asText();

        mockMvc.perform(get("/owners/me")
                        .header("Authorization", "Bearer " + ownerAccessToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)));
    }

    @Test
    void existingFirebaseCreatedOwnerAndResident_preserveIdsRolesProfilesAndBusinessRecordsViaBackendOtp() throws Exception {
        // 1. Seed existing Firebase-created Owner and business hierarchy (Property, Room, Bed)
        AuthSession firebaseOwner = authenticateAllowlistedOwnerOne();
        String originalOwnerId = firebaseOwner.userId();
        String ownerPhone = firebaseOwner.phone();
        String originalOwnerProfileId = ownerProfileRepository.findByUserId(UUID.fromString(originalOwnerId))
                .orElseThrow().getId().toString();

        String propertyId = extractId(mockMvc.perform(post("/properties")
                        .header("Authorization", "Bearer " + firebaseOwner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "Heritage Stay PG",
                                "propertyType", "CO_LIVING",
                                "addressLine1", "18 MG Road",
                                "city", "Bengaluru",
                                "state", "Karnataka",
                                "postalCode", "560001",
                                "emergencyContact", "+919900112233",
                                "defaultBillingDay", 5,
                                "gracePeriodDays", 3,
                                "lateFeeAmount", 200
                        ))))
                .andExpect(status().isCreated())
                .andReturn());

        String roomId = extractId(mockMvc.perform(post("/rooms")
                        .header("Authorization", "Bearer " + firebaseOwner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "propertyId", propertyId,
                                "roomNumber", "305",
                                "floorNumber", 3,
                                "sharingType", "SINGLE",
                                "baseMonthlyRent", 14000
                        ))))
                .andExpect(status().isCreated())
                .andReturn());

        String bedId = extractId(mockMvc.perform(post("/rooms/" + roomId + "/beds")
                        .header("Authorization", "Bearer " + firebaseOwner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"bedCode\":\"305-A\"}"))
                .andExpect(status().isCreated())
                .andReturn());

        // 2. Seed existing Firebase-created Resident, Booking, Invoice, and Payment
        String residentPhone = "+919877665544";
        AuthSession firebaseResident = authenticateEstablishedResident(
                "uid-existing-res-1", residentPhone, "Meera Nair");
        String originalResidentId = firebaseResident.userId();
        String originalResidentProfileId = residentProfileRepository.findByUserId(UUID.fromString(originalResidentId))
                .orElseThrow().getId().toString();

        // This resident is pre-existing data already linked to the owner; booking no longer links residents.
        var linkedProfile = residentProfileRepository.findByUserId(UUID.fromString(originalResidentId)).orElseThrow();
        linkedProfile.setOwnerId(UUID.fromString(originalOwnerId));
        residentProfileRepository.save(linkedProfile);

        String bookingId = extractId(mockMvc.perform(post("/bookings")
                        .header("Authorization", "Bearer " + firebaseOwner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "residentId", originalResidentId,
                                "bedId", bedId,
                                "checkInDate", LocalDate.now().toString(),
                                "agreedMonthlyRent", 14000,
                                "securityDepositAmount", 28000,
                                "depositStatus", "PAID"
                        ))))
                .andExpect(status().isCreated())
                .andReturn());

        String inviteCode = readMockInvitation(mockMvc.perform(post("/residents/" + originalResidentProfileId + "/invitations")
                        .header("Authorization", "Bearer " + firebaseOwner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("propertyId", propertyId, "expiresInHours", 48))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.inviteCode").doesNotExist())
                .andReturn());

        String invoiceId = extractId(mockMvc.perform(post("/invoices")
                        .header("Authorization", "Bearer " + firebaseOwner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "bookingId", bookingId,
                                "billingMonth", LocalDate.now().withDayOfMonth(1).toString(),
                                "utilityCharges", 500,
                                "penaltyFee", 0,
                                "dueDate", LocalDate.now().plusDays(5).toString()
                        ))))
                .andExpect(status().isCreated())
                .andReturn());

        mockMvc.perform(post("/payments")
                        .header("Authorization", "Bearer " + firebaseOwner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", invoiceId,
                                "paymentMethod", "UPI_MANUAL",
                                "amount", 14500,
                                "idempotencyKey", "mig-pay-1",
                                "referenceNumber", "UPI-MIG-001"
                        ))))
                .andExpect(status().isCreated());

        long userCountBefore = userRepository.count();

        // 3. Authenticate existing Firebase Owner via Backend OTP (accepting 10-digit input normalization too)
        String ownerChallengeId = extractData(mockMvc.perform(post("/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpRequestDto.builder().phone("9800000001").build())))
                .andExpect(status().isOk())
                .andReturn()).path("challengeId").asText();

        String ownerOtp = mockSmsProvider.getLastSentOtp(ownerPhone);

        MvcResult ownerOtpAuth = mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpVerifyDto.builder()
                                .phone(ownerPhone)
                                .otp(ownerOtp)
                                .challengeId(ownerChallengeId)
                                .build())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.newUser", is(false)))
                .andExpect(jsonPath("$.data.user.id", is(originalOwnerId)))
                .andExpect(jsonPath("$.data.user.phone", is(ownerPhone)))
                .andExpect(jsonPath("$.data.user.role", is("OWNER")))
                .andReturn();

        String migratedOwnerToken = extractData(ownerOtpAuth).path("accessToken").asText();
        assertThat(ownerProfileRepository.findByUserId(UUID.fromString(originalOwnerId))
                .orElseThrow().getId().toString()).isEqualTo(originalOwnerProfileId);
        assertThat(userRepository.findByPhone(ownerPhone).orElseThrow().getFirebaseUid()).isEqualTo("uid-owner-1");

        // Owner still accesses existing Property
        mockMvc.perform(get("/properties/" + propertyId)
                        .header("Authorization", "Bearer " + migratedOwnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name", is("Heritage Stay PG")));

        // 4. Authenticate existing Firebase Resident via Backend OTP with inviteCode -> preserves ID, role, profile, booking, invoice, payment
        String resChallengeId = extractData(mockMvc.perform(post("/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpRequestDto.builder().phone(residentPhone).build())))
                .andExpect(status().isOk())
                .andReturn()).path("challengeId").asText();
        String resOtp = mockSmsProvider.getLastSentOtp(residentPhone);

        MvcResult resOtpAuth = mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpVerifyDto.builder()
                                .phone(residentPhone)
                                .otp(resOtp)
                                .challengeId(resChallengeId)
                                .inviteCode(inviteCode)
                                .build())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.newUser", is(false)))
                .andExpect(jsonPath("$.data.user.id", is(originalResidentId)))
                .andExpect(jsonPath("$.data.user.phone", is(residentPhone)))
                .andExpect(jsonPath("$.data.user.role", is("RESIDENT")))
                .andReturn();

        String migratedResidentToken = extractData(resOtpAuth).path("accessToken").asText();
        assertThat(residentProfileRepository.findByUserId(UUID.fromString(originalResidentId))
                .orElseThrow().getId().toString()).isEqualTo(originalResidentProfileId);
        assertThat(userRepository.findByPhone(residentPhone).orElseThrow().getFirebaseUid()).isEqualTo("uid-existing-res-1");

        // No duplicate user rows created for existing Owner or Resident
        assertThat(userRepository.count()).isEqualTo(userCountBefore);

        // 5. Invitation validation: mismatched phone cannot claim resident's invite via backend OTP
        String wrongPhone = "+919877665599";
        String wrongChallenge = extractData(mockMvc.perform(post("/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpRequestDto.builder().phone(wrongPhone).build())))
                .andExpect(status().isOk())
                .andReturn()).path("challengeId").asText();
        String wrongOtp = mockSmsProvider.getLastSentOtp(wrongPhone);

        mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpVerifyDto.builder()
                                .phone(wrongPhone)
                                .otp(wrongOtp)
                                .challengeId(wrongChallenge)
                                .inviteCode(inviteCode)
                                .build())))
                .andExpect(status().isForbidden());

        // Existing Room/Booking, Invoice & Payment remain intact
        mockMvc.perform(get("/residents/me/room")
                        .header("Authorization", "Bearer " + migratedResidentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookingId", is(bookingId)))
                .andExpect(jsonPath("$.data.propertyName", is("Heritage Stay PG")))
                .andExpect(jsonPath("$.data.roomNumber", is("305")))
                .andExpect(jsonPath("$.data.bedNumber", is("305-A")));

        mockMvc.perform(get("/invoices")
                        .header("Authorization", "Bearer " + migratedResidentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].id", is(invoiceId)))
                .andExpect(jsonPath("$.data[0].status", is("PAID")));

        mockMvc.perform(get("/payments/search?page=0&size=10")
                        .header("Authorization", "Bearer " + migratedResidentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements", is(1)))
                .andExpect(jsonPath("$.data.items[0].referenceNumber", is("UPI-MIG-001")));
    }

    @Test
    void disabledAndLockedAccounts_cannotAuthenticateViaBackendOtp() throws Exception {
        String disabledPhone = "+919866554433";
        authenticateEstablishedResident("uid-disabled-user", disabledPhone, "Disabled User");
        User disabledUser = userRepository.findByPhone(disabledPhone).orElseThrow();
        disabledUser.setActive(false);
        userRepository.save(disabledUser);

        String disabledCid = extractData(mockMvc.perform(post("/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpRequestDto.builder().phone(disabledPhone).build())))
                .andExpect(status().isOk())
                .andReturn()).path("challengeId").asText();

        mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpVerifyDto.builder()
                                .phone(disabledPhone)
                                .otp(mockSmsProvider.getLastSentOtp(disabledPhone))
                                .challengeId(disabledCid)
                                .build())))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success", is(false)));

        String lockedPhone = "+919866554422";
        authenticateEstablishedResident("uid-locked-user", lockedPhone, "Locked User");
        User lockedUser = userRepository.findByPhone(lockedPhone).orElseThrow();
        lockedUser.setAccountNonLocked(false);
        userRepository.save(lockedUser);

        String lockedCid = extractData(mockMvc.perform(post("/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpRequestDto.builder().phone(lockedPhone).build())))
                .andExpect(status().isOk())
                .andReturn()).path("challengeId").asText();

        mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(OtpVerifyDto.builder()
                                .phone(lockedPhone)
                                .otp(mockSmsProvider.getLastSentOtp(lockedPhone))
                                .challengeId(lockedCid)
                                .build())))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.success", is(false)));
    }
}
