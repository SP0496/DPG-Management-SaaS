package com.pgmanagement.saas;

import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import java.util.Arrays;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = {
        "spring.jpa.properties.hibernate.generate_statistics=true",
        "logging.level.org.hibernate.engine.internal.StatisticalLoggingSessionEventListener=OFF"
})
class ReadPerformanceTest extends AbstractIntegrationTest {
    @PersistenceContext
    EntityManager em;

    @Test
    void ownerReads() throws Exception {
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
            for (String path : new String[]{"/residents/search?size=10", "/residents", "/owners/dashboard",
                    "/invoices/search", "/bookings/search"}) {
                long[] times = new long[5];
                long statements = 0;
                for (int i = -1; i < times.length; i++) {
                    em.clear();
                    stats.clear();
                    long start = System.nanoTime();
                    var response = mockMvc.perform(get(path).header("Authorization", "Bearer " + owner.accessToken()))
                            .andExpect(status().isOk()).andReturn().getResponse();
                    if (i >= 0) times[i] = System.nanoTime() - start;
                    statements = stats.getPrepareStatementCount();
                    if (path.contains("residents/search")) {
                        var data = objectMapper.readTree(response.getContentAsString()).path("data");
                        assertEquals(size, data.path("totalElements").asInt());
                        assertEquals(10, data.path("items").size());
                    }
                }
                if (path.startsWith("/residents")) {
                    org.junit.jupiter.api.Assertions.assertTrue(statements <= 4, "Resident SQL count: " + statements);
                }
                Arrays.sort(times);
                System.out.printf("BENCH %s rows=%d sql=%d median=%.2f ms%n",
                        path, size, statements, times[2] / 1e6);
            }
        }
    }
}
