package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Testcontainers(disabledWithoutDocker = true)
class ConcurrentPaymentConfirmationPostgresTest extends BookingFixtureSupport {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    private static final Path DOCUMENTS_DIR = createDocumentsTempDir();

    @Autowired
    JdbcTemplate sql;

    @DynamicPropertySource
    static void configurePostgresAndTestSecrets(DynamicPropertyRegistry registry) {
        byte[] bankKey = new byte[32];
        new SecureRandom().nextBytes(bankKey);
        String encodedBankKey = Base64.getEncoder().encodeToString(bankKey);

        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("BANK_ENCRYPTION_KEY", () -> encodedBankKey);
        registry.add("app.storage.documents-dir", () -> DOCUMENTS_DIR.toAbsolutePath().toString());
    }

    @AfterAll
    static void cleanupDocumentsDir() throws IOException {
        if (Files.notExists(DOCUMENTS_DIR)) {
            return;
        }
        try (Stream<Path> paths = Files.walk(DOCUMENTS_DIR)) {
            paths.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {
                    // Best-effort cleanup for isolated test PDF temp files.
                }
            });
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentConfirmationsOfSameSubmissionCreditInvoiceExactlyOnce() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String ownerAuth = "Bearer " + owner.accessToken();

        String propertyId = createProperty(owner, "PG Same Sub Court", "Bengaluru");
        String roomId = createRoom(owner, propertyId, "101", 1, "SINGLE", 12000);
        String bedId = addBed(owner, roomId, "101-A");

        JsonNode residentProfile = onboardResident(owner, "+919882000101", "Same Sub Resident");
        String residentUserId = residentProfile.path("userId").asText();
        createBooking(owner, residentUserId, bedId, 12000);
        AuthSession residentSession = authenticateEstablishedResident("uid-pg-same-sub", "+919882000101", null);

        String invoiceId = generateMonthlyInvoice(ownerAuth, propertyId, residentUserId);
        String subId = submitPayment(
                residentSession.accessToken(),
                invoiceId,
                "NEFT",
                12000,
                "PG-SAME-SUB-001",
                "pg-same-sub-key-001"
        );

        var barrier = new CyclicBarrier(2);
        var executor = Executors.newFixedThreadPool(2);
        try {
            Future<MvcResult> first = executor.submit(confirmCall(ownerAuth, subId, "Verified bank credit #1", barrier));
            Future<MvcResult> second = executor.submit(confirmCall(ownerAuth, subId, "Verified bank credit #2", barrier));

            MvcResult res1 = first.get(15, TimeUnit.SECONDS);
            MvcResult res2 = second.get(15, TimeUnit.SECONDS);

            assertThat(res1.getResponse().getStatus()).isEqualTo(200);
            assertThat(res2.getResponse().getStatus()).isEqualTo(200);

            JsonNode data1 = extractData(res1);
            JsonNode data2 = extractData(res2);

            assertThat(data1.path("status").asText()).isEqualTo("CONFIRMED");
            assertThat(data2.path("status").asText()).isEqualTo("CONFIRMED");
            assertThat(data1.path("receiptNumber").asText()).isNotBlank();
            assertThat(data2.path("receiptNumber").asText()).isEqualTo(data1.path("receiptNumber").asText());
            assertThat(data1.path("paymentId").asText()).isNotBlank();
            assertThat(data2.path("paymentId").asText()).isEqualTo(data1.path("paymentId").asText());

            UUID invoiceUuid = UUID.fromString(invoiceId);
            UUID submissionUuid = UUID.fromString(subId);

            assertThat(sql.queryForObject(
                    "SELECT COUNT(*) FROM payments WHERE invoice_id = ?",
                    Integer.class, invoiceUuid))
                    .isEqualTo(1);
            assertThat(sql.queryForObject(
                    "SELECT COUNT(*) FROM payment_confirmations WHERE submission_id = ?",
                    Integer.class, submissionUuid))
                    .isEqualTo(1);
            assertThat(sql.queryForObject(
                    "SELECT paid_amount_paise FROM rent_invoices WHERE id = ?",
                    Long.class, invoiceUuid))
                    .isEqualTo(1200000L);
            assertThat(sql.queryForObject(
                    "SELECT total_amount_paise FROM rent_invoices WHERE id = ?",
                    Long.class, invoiceUuid))
                    .isEqualTo(1200000L);
            assertThat(sql.queryForObject(
                    "SELECT status FROM rent_invoices WHERE id = ?",
                    String.class, invoiceUuid))
                    .isEqualTo("PAID");
        } finally {
            executor.shutdownNow();
        }
    }

    private Callable<MvcResult> confirmCall(
            String ownerAuth, String submissionId, String remarks, CyclicBarrier barrier) throws Exception {
        String body = objectMapper.writeValueAsString(Map.of("remarks", remarks));
        return () -> {
            barrier.await(10, TimeUnit.SECONDS);
            return mockMvc.perform(post("/payments/submissions/" + submissionId + "/confirm")
                            .header("Authorization", ownerAuth)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andReturn();
        };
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
                                "securityDepositAmount", rent * 2,
                                "depositStatus", "PAID"
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String generateMonthlyInvoice(String ownerAuth, String propertyId, String residentUserId) throws Exception {
        LocalDate currentMonth = LocalDate.now().withDayOfMonth(1);
        MvcResult genRes = mockMvc.perform(post("/invoices/generate-monthly")
                        .header("Authorization", ownerAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billingMonth", currentMonth.toString(),
                                "propertyId", propertyId,
                                "utilityCharges", 0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode generatedList = extractData(genRes).path("generatedInvoices");
        return findInvoiceIdByResident(generatedList, residentUserId);
    }

    private String submitPayment(
            String residentAccessToken,
            String invoiceId,
            String method,
            int amount,
            String utrReference,
            String idempotencyKey) throws Exception {
        MvcResult submitRes = mockMvc.perform(post("/payments/submissions")
                        .header("Authorization", "Bearer " + residentAccessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", invoiceId,
                                "paymentMethod", method,
                                "amount", amount,
                                "utrReference", utrReference,
                                "idempotencyKey", idempotencyKey
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING_VERIFICATION"))
                .andReturn();
        return extractData(submitRes).path("id").asText();
    }

    private String findInvoiceIdByResident(JsonNode listNode, String residentUserId) {
        for (JsonNode item : listNode) {
            if (residentUserId.equals(item.path("residentId").asText())) {
                return item.path("id").asText();
            }
        }
        throw new IllegalStateException("Invoice not found for resident " + residentUserId);
    }

    private static Path createDocumentsTempDir() {
        try {
            return Files.createTempDirectory("stayledger-pg-test-docs-");
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to create temp dir for PostgreSQL test PDFs", ex);
        }
    }
}
