package com.pgmanagement.saas;

import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.repository.ResidentInvitationRepository;
import com.pgmanagement.saas.modules.resident.service.ResidentInvitationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Both requests need committed fixtures, isolated from the rollback-based shared integration suite.
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:invitation_race;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH")
class InvitationConcurrencyIntegrationTest extends AbstractIntegrationTest {
    @Autowired private ResidentInvitationService service;
    @Autowired private ResidentInvitationRepository invitations;

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void onlyOneTransactionCanAcceptTheSameInvitation() throws Exception {
        var owner = authenticateAllowlistedOwnerOne();
        var profile = extractData(mockMvc.perform(post("/residents")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("phone", "+919877712344", "fullName", "Invited Tenant"))))
                .andExpect(status().isCreated()).andReturn());
        String code = createResidentInvitation(owner, profile.path("id").asText());
        UUID userId = UUID.fromString(profile.path("userId").asText());

        var start = new CyclicBarrier(2);
        Callable<Boolean> redeem = () -> {
            start.await(10, TimeUnit.SECONDS);
            try {
                return service.acceptInvitationAsResident(userId, code).getStatus() == InvitationStatus.ACCEPTED;
            } catch (ResidentInvitationService.InvalidInvitation alreadyUsed) {
                return false;
            }
        };
        var executor = Executors.newFixedThreadPool(2);
        try {
            var first = executor.submit(redeem);
            var second = executor.submit(redeem);
            assertThat(first.get(15, TimeUnit.SECONDS)).isNotEqualTo(second.get(15, TimeUnit.SECONDS));
            assertThat(invitations.findAllByOwnerIdOrderByCreatedAtDesc(UUID.fromString(owner.userId())))
                    .singleElement().satisfies(i -> assertThat(i.getStatus()).isEqualTo(InvitationStatus.ACCEPTED));
        } finally {
            executor.shutdownNow();
        }
    }
}
