package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.auth.otp.OtpChallenge;
import com.pgmanagement.saas.modules.auth.otp.OtpStorage;
import com.pgmanagement.saas.modules.auth.sms.MockSmsProvider;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class DevOtpControllerIntegrationTest extends AbstractIntegrationTest {

    private static final List<String> SYNTHETIC_PHONES = List.of(
            "+919900110001",
            "+919900110002",
            "+919900110003",
            "+919900110004",
            "+919900110005",
            "+919900110006"
    );

    @Autowired
    private OtpStorage otpStorage;

    @Autowired
    private MockSmsProvider mockSmsProvider;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ObjectProvider<StringRedisTemplate> redisTemplateProvider;

    @BeforeEach
    @AfterEach
    void cleanupSyntheticOtpState() {
        StringRedisTemplate redis = redisTemplateProvider.getIfAvailable();
        for (String phone : SYNTHETIC_PHONES) {
            mockSmsProvider.removeOtp(phone);
            otpStorage.deleteChallenge(phone);
            if (redis != null) {
                redis.delete("otp:challenge:" + phone);
                redis.delete("otp:cooldown:" + phone);
                Set<String> hourlyKeys = redis.keys("otp:rate:phone:" + phone + "*");
                if (hourlyKeys != null && !hourlyKeys.isEmpty()) {
                    redis.delete(hourlyKeys);
                }
            }
        }
    }

    @Test
    void devTestProfileCanRetrieveOtpAndPreventsReuse() throws Exception {
        String phone = "+919900110001";
        seedEstablishedResident(phone, "Synthetic Dev Resident");

        MvcResult requestResult = mockMvc.perform(post("/auth/otp/request")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.1");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", phone))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)))
                .andExpect(jsonPath("$.data.challengeId", notNullValue()))
                .andExpect(jsonPath("$.data.otp").doesNotExist())
                .andReturn();

        JsonNode reqData = objectMapper.readTree(requestResult.getResponse().getContentAsString()).path("data");
        String challengeId = reqData.path("challengeId").asText();

        MvcResult devOtpResult = mockMvc.perform(get("/dev/auth/otp")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.1");
                            return req;
                        })
                        .param("phone", phone))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
                .andExpect(jsonPath("$.data.challengeId", is(challengeId)))
                .andExpect(jsonPath("$.data.phone", is(phone)))
                .andExpect(jsonPath("$.data.otp", matchesPattern("^\\d{6}$")))
                .andReturn();

        String retrievedOtp = objectMapper.readTree(devOtpResult.getResponse().getContentAsString())
                .path("data").path("otp").asText();

        mockMvc.perform(post("/auth/otp/verify")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.1");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phone", phone,
                                "otp", retrievedOtp,
                                "challengeId", challengeId,
                                "fullName", "Synthetic Dev Resident"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.accessToken", notNullValue()))
                .andExpect(jsonPath("$.data.refreshToken", notNullValue()))
                .andExpect(jsonPath("$.data.user.role", is("RESIDENT")));

        // Single-use: OTP cannot be reused after successful verification
        mockMvc.perform(post("/auth/otp/verify")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.1");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phone", phone,
                                "otp", retrievedOtp,
                                "challengeId", challengeId
                        ))))
                .andExpect(status().isBadRequest());

        // Consumed challenge must no longer be served by dev OTP endpoint
        mockMvc.perform(get("/dev/auth/otp")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.1");
                            return req;
                        })
                        .param("phone", phone))
                .andExpect(status().isNotFound());
    }

    @Test
    void incorrectOtpIsRejectedAndLockoutClearsDevRetrieval() throws Exception {
        String phone = "+919900110002";

        mockMvc.perform(post("/auth/otp/request")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.2");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", phone))))
                .andExpect(status().isOk());

        MvcResult devOtpResult = mockMvc.perform(get("/dev/auth/otp")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.2");
                            return req;
                        })
                        .param("phone", phone))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode devData = objectMapper.readTree(devOtpResult.getResponse().getContentAsString()).path("data");
        String challengeId = devData.path("challengeId").asText();
        String realOtp = devData.path("otp").asText();
        String wrongOtp = "000000".equals(realOtp) ? "111111" : "000000";

        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/auth/otp/verify")
                            .with(req -> {
                                req.setRemoteAddr("127.0.10.2");
                                return req;
                            })
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "phone", phone,
                                    "otp", wrongOtp,
                                    "challengeId", challengeId
                            ))))
                    .andExpect(status().isBadRequest());
        }

        // After 3 failed attempts, real OTP must be rejected and dev retrieval must return 404
        mockMvc.perform(post("/auth/otp/verify")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.2");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phone", phone,
                                "otp", realOtp,
                                "challengeId", challengeId
                        ))))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/dev/auth/otp")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.2");
                            return req;
                        })
                        .param("phone", phone))
                .andExpect(status().isNotFound());
    }

    @Test
    void expiredOtpIsRejectedOnVerifyAndDevRetrieval() throws Exception {
        String phone = "+919900110003";

        mockMvc.perform(post("/auth/otp/request")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.3");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", phone))))
                .andExpect(status().isOk());

        MvcResult devOtpResult = mockMvc.perform(get("/dev/auth/otp")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.3");
                            return req;
                        })
                        .param("phone", phone))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode devData = objectMapper.readTree(devOtpResult.getResponse().getContentAsString()).path("data");
        String challengeId = devData.path("challengeId").asText();
        String otp = devData.path("otp").asText();

        OtpChallenge activeChallenge = otpStorage.getChallenge(phone).orElseThrow();
        OtpChallenge shortTtlChallenge = new OtpChallenge(
                activeChallenge.challengeId(),
                activeChallenge.e164Phone(),
                activeChallenge.otpHash(),
                activeChallenge.attempts(),
                Instant.now(),
                Instant.now().plusSeconds(1)
        );
        otpStorage.saveChallenge(shortTtlChallenge, 1);

        long deadline = System.currentTimeMillis() + 3000L;
        while (otpStorage.getChallenge(phone).isPresent() && System.currentTimeMillis() < deadline) {
            Thread.sleep(100L);
        }

        mockMvc.perform(get("/dev/auth/otp")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.3");
                            return req;
                        })
                        .param("phone", phone))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/auth/otp/verify")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.3");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phone", phone,
                                "otp", otp,
                                "challengeId", challengeId
                        ))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void nonLoopbackClientCannotAccessDevOtpEndpoint() throws Exception {
        String phone = "+919900110004";

        mockMvc.perform(post("/auth/otp/request")
                        .with(req -> {
                            req.setRemoteAddr("127.0.10.4");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", phone))))
                .andExpect(status().isOk());

        mockMvc.perform(get("/dev/auth/otp")
                        .with(req -> {
                            req.setRemoteAddr("203.0.113.25");
                            return req;
                        })
                        .param("phone", phone))
                .andExpect(status().isForbidden());
    }

    @Test
    void existingOwnerAndResidentAccountIdsAndRolesRemainUnchanged() throws Exception {
        String ownerPhone = "+919900110005";
        String residentPhone = "+919900110006";

        User existingOwner = userRepository.save(User.builder()
                .phone(ownerPhone)
                .fullName("Existing Firebase Owner")
                .role(Role.OWNER)
                .firebaseUid("fb-owner-" + UUID.randomUUID())
                .active(true)
                .accountNonLocked(true)
                .build());

        User existingResident = userRepository.save(User.builder()
                .phone(residentPhone)
                .fullName("Existing Firebase Resident")
                .role(Role.RESIDENT)
                .firebaseUid("fb-resident-" + UUID.randomUUID())
                .active(true)
                .accountNonLocked(true)
                .build());

        assertExistingUserPreservedAfterDevOtpLogin(existingOwner, "127.0.10.5");
        assertExistingUserPreservedAfterDevOtpLogin(existingResident, "127.0.10.6");
    }

    private void assertExistingUserPreservedAfterDevOtpLogin(User existingUser, String loopbackIp) throws Exception {
        UUID originalId = existingUser.getId();
        Role originalRole = existingUser.getRole();
        String originalFirebaseUid = existingUser.getFirebaseUid();
        String phone = existingUser.getPhone();

        mockMvc.perform(post("/auth/otp/request")
                        .with(req -> {
                            req.setRemoteAddr(loopbackIp);
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", phone))))
                .andExpect(status().isOk());

        MvcResult devOtpResult = mockMvc.perform(get("/dev/auth/otp")
                        .with(req -> {
                            req.setRemoteAddr(loopbackIp);
                            return req;
                        })
                        .param("phone", phone))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode devData = objectMapper.readTree(devOtpResult.getResponse().getContentAsString()).path("data");
        String challengeId = devData.path("challengeId").asText();
        String otp = devData.path("otp").asText();

        MvcResult verifyResult = mockMvc.perform(post("/auth/otp/verify")
                        .with(req -> {
                            req.setRemoteAddr(loopbackIp);
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phone", phone,
                                "otp", otp,
                                "challengeId", challengeId
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.newUser", is(false)))
                .andExpect(jsonPath("$.data.user.id", is(originalId.toString())))
                .andExpect(jsonPath("$.data.user.role", is(originalRole.name())))
                .andReturn();

        JsonNode authData = objectMapper.readTree(verifyResult.getResponse().getContentAsString()).path("data");
        assertNotNull(authData.path("accessToken").asText());
        assertFalse(authData.path("accessToken").asText().isBlank());

        User reloaded = userRepository.findByPhone(phone).orElseThrow();
        assertEquals(originalId, reloaded.getId());
        assertEquals(originalRole, reloaded.getRole());
        assertEquals(originalFirebaseUid, reloaded.getFirebaseUid());
    }
}
