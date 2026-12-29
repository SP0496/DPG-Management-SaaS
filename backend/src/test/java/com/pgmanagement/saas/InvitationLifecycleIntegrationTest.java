package com.pgmanagement.saas;

import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.entity.ResidentInvitation;
import com.pgmanagement.saas.modules.resident.repository.ResidentInvitationRepository;
import com.pgmanagement.saas.modules.resident.service.ResidentInvitationService;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class InvitationLifecycleIntegrationTest extends AbstractIntegrationTest {
    private static final String PHONE = "+919877712345";
    @Autowired private ResidentInvitationRepository invitations;
    @Autowired private ResidentInvitationService service;
    @Autowired private EntityManager em;
    private AuthSession owner;
    private String profileId;
    private ResidentInvitation invitation;
    private String code;

    @BeforeEach
    void setUp() throws Exception {
        owner = authenticateAllowlistedOwnerOne();
        profileId = extractId(mockMvc.perform(post("/residents")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", PHONE, "fullName", "Invited Tenant"))))
                .andExpect(status().isCreated()).andReturn());
        code = createResidentInvitation(owner, profileId);
        invitation = invitations.findFirstByPhoneOrderByCreatedAtDesc(PHONE).orElseThrow();
        assertThat(invitation.getTokenHash()).hasSize(64).isNotEqualTo(code);
    }

    @Test
    void precheckNormalizesPhoneAndDoesNotIssueTokensOrBypassPhoneAuthentication() throws Exception {
        check("+919877712346", code).andExpect(status().isBadRequest());
        check("98777-12345", code).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("VERIFIED"))
                .andExpect(jsonPath("$.data.accessToken").doesNotExist())
                .andExpect(jsonPath("$.data.inviteCode").doesNotExist());
        assertThat(invitation.getAcceptedAt()).isNull();
        mockMvc.perform(post("/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", PHONE, "otp", "123456", "inviteCode", code))))
                .andExpect(status().isBadRequest());
        assertThat(invitation.getAcceptedAt()).isNull();
        var resident = authenticateWithFirebase("uid-invited-lifecycle", PHONE, null, null, code);
        assertThat(resident.userId()).isEqualTo(invitation.getResidentUserId().toString());
        assertThat(invitation.getAcceptedAt()).isNotNull();
        check(PHONE, code).andExpect(status().isBadRequest());
        mockMvc.perform(post("/residents/me/invitations/accept")
                        .header("Authorization", "Bearer " + resident.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("inviteCode", code))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void invalidCodesLockOutAfterFiveAttempts() throws Exception {
        for (int attempt = 0; attempt < 5; attempt++) {
            check(PHONE, "wrong-code").andExpect(status().isBadRequest());
        }
        invitations.flush();
        em.clear();
        ResidentInvitation locked = invitations.findById(invitation.getId()).orElseThrow();
        assertThat(locked.getFailedAttempts()).isEqualTo(5);
        assertThat(locked.getStatus()).isEqualTo(InvitationStatus.FAILED);
        check(PHONE, code).andExpect(status().isBadRequest());
    }

    @Test
    void expiredCodesAreRejected() {
        invitation.setExpiresAt(Instant.now().minusSeconds(1));
        assertThatThrownBy(() -> service.precheck(PHONE, code)).isInstanceOf(BadRequestException.class);
        assertThat(invitation.getStatus()).isEqualTo(InvitationStatus.EXPIRED);
    }

    @Test
    void duplicateAndRapidResendRejectedAndOnlyCorrectOwnerCanCancel() throws Exception {
        AuthSession other = authenticateAllowlistedOwnerTwo();
        mockMvc.perform(post("/residents/" + profileId + "/invitations")
                        .header("Authorization", "Bearer " + owner.accessToken()))
                .andExpect(status().isConflict());
        String path = "/residents/invitations/" + invitation.getId();
        mockMvc.perform(post(path + "/resend").header("Authorization", "Bearer " + owner.accessToken()))
                .andExpect(status().isConflict());
        mockMvc.perform(patch(path + "/revoke").header("Authorization", "Bearer " + other.accessToken()))
                .andExpect(status().isNotFound());
        mockMvc.perform(patch(path + "/revoke").header("Authorization", "Bearer " + owner.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CANCELLED"));
        check(PHONE, code).andExpect(status().isBadRequest());
    }

    @Test
    void resendRotatesCodeAndInvalidatesPriorInvitation() throws Exception {
        invitation.setCreatedAt(Instant.now().minusSeconds(65));
        var replacement = mockMvc.perform(post("/residents/invitations/" + invitation.getId() + "/resend")
                        .header("Authorization", "Bearer " + owner.accessToken()))
                .andExpect(status().isCreated()).andReturn();
        String newCode = readMockInvitation(replacement);
        assertThat(invitation.getStatus()).isEqualTo(InvitationStatus.CANCELLED);
        assertThat(newCode).isNotEqualTo(code);
        check(PHONE, code).andExpect(status().isBadRequest());
        check(PHONE, newCode).andExpect(status().isOk());
        assertThat(invitations.countPending(UUID.fromString(owner.userId()), null)).isEqualTo(1);
    }

    @Test
    void separateProfileAndKycUpdatesSurviveRejectionAndReviewByOwningAccount() throws Exception {
        var resident = authenticateWithFirebase("uid-kyc", PHONE, null, null, code);
        String auth = "Bearer " + resident.accessToken();
        String ownerAuth = "Bearer " + owner.accessToken();
        String url = "/residents/" + profileId;
        mockMvc.perform(patch(url + "/verify-kyc").header("Authorization", ownerAuth))
                .andExpect(status().isConflict());
        mockMvc.perform(put("/residents/me").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"occupation\":\"Student\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.kycStatus").value("NOT_SUBMITTED"));
        String proof = "{\"idProofType\":\"Test ID\",\"idProofLast4\":\"AB12\"}";
        mockMvc.perform(put("/residents/me").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content(proof))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.occupation").value("Student"))
                .andExpect(jsonPath("$.data.kycStatus").value("PENDING"));
        mockMvc.perform(patch(url + "/verify-kyc").header("Authorization", "Bearer " + authenticateAllowlistedOwnerTwo().accessToken()))
                .andExpect(status().isNotFound());
        mockMvc.perform(patch(url + "/reject-kyc").header("Authorization", ownerAuth)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Recheck document type\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.kycStatus").value("REJECTED"))
                .andExpect(jsonPath("$.data.kycRejectionReason").value("Recheck document type"));
        mockMvc.perform(put("/residents/me").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content(proof))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.kycStatus").value("PENDING"));
        mockMvc.perform(patch(url + "/verify-kyc").header("Authorization", ownerAuth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.kycVerified").value(true));
        mockMvc.perform(put("/residents/me").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"occupation\":\"Engineer\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.idProofLast4").value("AB12"))
                .andExpect(jsonPath("$.data.kycStatus").value("VERIFIED"));
        mockMvc.perform(patch("/users/me").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"fullName\":\"Changed Name\"}"))
                .andExpect(status().isConflict());
        mockMvc.perform(put("/residents/me").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content(proof.replace("AB12", "XY34")))
                .andExpect(status().isConflict());
    }

    private ResultActions check(String phone, String candidate) throws Exception {
        return mockMvc.perform(post("/auth/invitations/verify")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("phone", phone, "inviteCode", candidate))));
    }
}
