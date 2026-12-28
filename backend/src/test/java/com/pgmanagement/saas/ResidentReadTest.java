package com.pgmanagement.saas;

import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = {
        "spring.jpa.properties.hibernate.generate_statistics=true",
        "logging.level.org.hibernate.engine.internal.StatisticalLoggingSessionEventListener=OFF"
})
class ResidentReadTest extends AbstractIntegrationTest {
    @PersistenceContext
    EntityManager em;

    @Test
    void queryCountsStayBoundedAsTheOwnerGrows() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        var stats = em.getEntityManagerFactory().unwrap(SessionFactory.class).getStatistics();
        int existing = 0;
        for (int size : new int[]{10, 100}) {
            while (existing < size) {
                User user = User.builder().phone("+919777000%03d".formatted(existing))
                        .fullName("Fixture %03d".formatted(existing++)).role(Role.RESIDENT).build();
                em.persist(user);
                em.persist(ResidentProfile.builder().userId(user.getId())
                        .ownerId(UUID.fromString(owner.userId())).build());
            }
            em.flush();
            for (String path : new String[]{"/residents", "/residents/search?size=10",
                    "/residents/search?unassignedOnly=true&size=10"}) {
                em.clear();
                stats.clear();
                var response = mockMvc.perform(get(path).header("Authorization", "Bearer " + owner.accessToken()))
                        .andExpect(status().isOk()).andReturn().getResponse();
                var data = objectMapper.readTree(response.getContentAsByteArray()).path("data");
                if (path.equals("/residents")) {
                    assertEquals(size, data.size());
                } else {
                    assertEquals(size, data.path("totalElements").asInt());
                    assertEquals(10, data.path("items").size());
                    assertEquals("Fixture 000", data.path("items").get(0).path("fullName").asText());
                }
                long statements = stats.getPrepareStatementCount();
                org.junit.jupiter.api.Assertions.assertTrue(statements > 0 && statements <= 4,
                        path + " executed " + statements + " statements");
            }
        }
        mockMvc.perform(get("/residents/search").param("search", "%").param("page", "1")
                        .header("Authorization", "Bearer " + owner.accessToken()))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers
                        .jsonPath("$.data.hasPrevious").value(false));
    }
}
