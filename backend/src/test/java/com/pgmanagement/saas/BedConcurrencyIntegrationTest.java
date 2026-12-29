package com.pgmanagement.saas;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:bed_race;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH")
class BedConcurrencyIntegrationTest extends BookingFixtureSupport {
    @Autowired JdbcTemplate sql;

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void twoVerifiedResidentsCannotReserveOneBed() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String auth = "Bearer " + owner.accessToken();
        String property = createProperty(owner, "Garden Court", "Bengaluru");
        String room = createRoom(owner, property, "205", 2, "DOUBLE", 9000);
        String bed = addBed(owner, room, "205-A");
        var barrier = new CyclicBarrier(2);
        var executor = Executors.newFixedThreadPool(2);
        try {
            var a = reservation(owner, auth, bed, "+919877702311", barrier, false);
            var b = reservation(owner, auth, bed, "+919877702312", barrier, true);
            var first = executor.submit(a);
            var second = executor.submit(b);
            assertThat(java.util.List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(201, 409);
            UUID id = UUID.fromString(bed);
            assertThat(sql.queryForObject("SELECT status FROM beds WHERE id=?", String.class, id)).isEqualTo("RESERVED");
            assertThat(sql.queryForList("SELECT status FROM bookings WHERE bed_id=?", String.class, id))
                    .containsExactly("PENDING");
        } finally {
            executor.shutdownNow();
        }
    }

    private Callable<Integer> reservation(AuthSession owner, String auth, String bed, String phone,
                                          CyclicBarrier barrier, boolean future) throws Exception {
        var profile = onboardResident(owner, phone, "Test Occupant");
        var tenant = authenticateEstablishedResident("race-" + phone, phone, null);
        verifyIdentity(auth, "Bearer " + tenant.accessToken(), profile.path("id").asText());
        String body = objectMapper.writeValueAsString(Map.of("residentId", tenant.userId(), "bedId", bed,
                "checkInDate", LocalDate.now().plusDays(future ? 5 : 0).toString(), "agreedMonthlyRent", 9000,
                "securityDepositAmount", 9000, "depositStatus", future ? "PAID" : "PENDING"));
        return () -> {
            barrier.await(10, TimeUnit.SECONDS);
            return mockMvc.perform(post("/bookings").header("Authorization", auth)
                    .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse().getStatus();
        };
    }
}
