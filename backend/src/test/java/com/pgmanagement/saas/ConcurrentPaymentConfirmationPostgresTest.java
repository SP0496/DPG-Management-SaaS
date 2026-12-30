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

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentSubmissionsSharingSameUtrRejectDuplicateAndCreditLedgerOnce() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String ownerAuth = "Bearer " + owner.accessToken();
        UUID ownerUuid = UUID.fromString(owner.userId());

        String propertyId = createProperty(owner, "PG Dup UTR Court", "Bengaluru");
        String roomId = createRoom(owner, propertyId, "201", 2, "DOUBLE", 12000);
        String bedAId = addBed(owner, roomId, "201-A");
        String bedBId = addBed(owner, roomId, "201-B");

        JsonNode resA = onboardResident(owner, "+919882000201", "Dup UTR Resident A");
        JsonNode resB = onboardResident(owner, "+919882000202", "Dup UTR Resident B");
        String resAId = resA.path("userId").asText();
        String resBId = resB.path("userId").asText();

        createBooking(owner, resAId, bedAId, 12000);
        createBooking(owner, resBId, bedBId, 12000);

        AuthSession sessionA = authenticateEstablishedResident("uid-pg-dup-utr-a", "+919882000201", null);
        AuthSession sessionB = authenticateEstablishedResident("uid-pg-dup-utr-b", "+919882000202", null);

        JsonNode generated = generateMonthlyInvoices(ownerAuth, propertyId);
        String invoiceAId = findInvoiceIdByResident(generated, resAId);
        String invoiceBId = findInvoiceIdByResident(generated, resBId);

        var barrier = new CyclicBarrier(2);
        var executor = Executors.newFixedThreadPool(2);
        try {
            Future<MvcResult> futureA = executor.submit(submitPaymentCall(
                    sessionA.accessToken(), invoiceAId, "NEFT", 12000, "PG-UTR-RACE-7788", "pg-dup-utr-a", barrier));
            Future<MvcResult> futureB = executor.submit(submitPaymentCall(
                    sessionB.accessToken(), invoiceBId, "NEFT", 12000, "  pg-utr-race-7788  ", "pg-dup-utr-b", barrier));

            MvcResult resultA = futureA.get(15, TimeUnit.SECONDS);
            MvcResult resultB = futureB.get(15, TimeUnit.SECONDS);

            int statusA = resultA.getResponse().getStatus();
            int statusB = resultB.getResponse().getStatus();
            assertThat(List.of(statusA, statusB)).containsExactlyInAnyOrder(201, 409);

            MvcResult winnerResult = statusA == 201 ? resultA : resultB;
            UUID winningInvoiceUuid = UUID.fromString(statusA == 201 ? invoiceAId : invoiceBId);
            UUID losingInvoiceUuid = UUID.fromString(statusA == 201 ? invoiceBId : invoiceAId);
            String winnerSubId = extractData(winnerResult).path("id").asText();

            mockMvc.perform(post("/payments/submissions/" + winnerSubId + "/confirm")
                            .header("Authorization", ownerAuth)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of("remarks", "Verified bank credit"))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("CONFIRMED"));

            assertThat(sql.queryForObject(
                    "SELECT COUNT(*) FROM payment_submissions WHERE owner_id = ? AND normalized_utr = ?",
                    Integer.class, ownerUuid, "PG-UTR-RACE-7788"))
                    .isEqualTo(1);
            assertThat(sql.queryForObject(
                    "SELECT COUNT(*) FROM payments WHERE owner_id = ? AND UPPER(TRIM(reference_number)) = ?",
                    Integer.class, ownerUuid, "PG-UTR-RACE-7788"))
                    .isEqualTo(1);
            assertThat(sql.queryForObject(
                    "SELECT SUM(paid_amount_paise) FROM rent_invoices WHERE id IN (?, ?)",
                    Long.class, winningInvoiceUuid, losingInvoiceUuid))
                    .isEqualTo(1200000L);
            assertThat(sql.queryForObject(
                    "SELECT paid_amount_paise FROM rent_invoices WHERE id = ?",
                    Long.class, winningInvoiceUuid))
                    .isEqualTo(1200000L);
            assertThat(sql.queryForObject(
                    "SELECT status FROM rent_invoices WHERE id = ?",
                    String.class, winningInvoiceUuid))
                    .isEqualTo("PAID");
            assertThat(sql.queryForObject(
                    "SELECT paid_amount_paise FROM rent_invoices WHERE id = ?",
                    Long.class, losingInvoiceUuid))
                    .isEqualTo(0L);
            assertThat(sql.queryForObject(
                    "SELECT status FROM rent_invoices WHERE id = ?",
                    String.class, losingInvoiceUuid))
                    .isEqualTo("ISSUED");
        } finally {
            executor.shutdownNow();
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentManualPaymentAndSubmissionSharingSameUtrAllowOnlyOneLedgerRecord() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String ownerAuth = "Bearer " + owner.accessToken();
        UUID ownerUuid = UUID.fromString(owner.userId());

        String propertyId = createProperty(owner, "PG Cross Ledger Court", "Bengaluru");
        String roomId = createRoom(owner, propertyId, "301", 3, "DOUBLE", 12000);
        String bedAId = addBed(owner, roomId, "301-A");
        String bedBId = addBed(owner, roomId, "301-B");

        JsonNode resA = onboardResident(owner, "+919882000301", "Cross Ledger Resident A");
        JsonNode resB = onboardResident(owner, "+919882000302", "Cross Ledger Resident B");
        String resAId = resA.path("userId").asText();
        String resBId = resB.path("userId").asText();

        createBooking(owner, resAId, bedAId, 12000);
        createBooking(owner, resBId, bedBId, 12000);

        AuthSession sessionB = authenticateEstablishedResident("uid-pg-cross-b", "+919882000302", null);

        JsonNode generated = generateMonthlyInvoices(ownerAuth, propertyId);
        String invoiceAId = findInvoiceIdByResident(generated, resAId);
        String invoiceBId = findInvoiceIdByResident(generated, resBId);

        var barrier = new CyclicBarrier(2);
        var executor = Executors.newFixedThreadPool(2);
        try {
            Future<MvcResult> manualFuture = executor.submit(recordManualPaymentCall(
                    ownerAuth, invoiceAId, "UPI_MANUAL", 12000, "PG-CROSS-UTR-9911", "pg-manual-cross-1", barrier));
            Future<MvcResult> submissionFuture = executor.submit(submitPaymentCall(
                    sessionB.accessToken(), invoiceBId, "NEFT", 12000, " pg-cross-utr-9911 ", "pg-sub-cross-1", barrier));

            MvcResult manualResult = manualFuture.get(15, TimeUnit.SECONDS);
            MvcResult submissionResult = submissionFuture.get(15, TimeUnit.SECONDS);

            int manualStatus = manualResult.getResponse().getStatus();
            int submissionStatus = submissionResult.getResponse().getStatus();
            assertThat(List.of(manualStatus, submissionStatus)).containsExactlyInAnyOrder(201, 409);

            int paymentRows = sql.queryForObject(
                    "SELECT COUNT(*) FROM payments WHERE owner_id = ? AND UPPER(TRIM(reference_number)) = ?",
                    Integer.class, ownerUuid, "PG-CROSS-UTR-9911");
            int submissionRows = sql.queryForObject(
                    "SELECT COUNT(*) FROM payment_submissions WHERE owner_id = ? AND normalized_utr = ?",
                    Integer.class, ownerUuid, "PG-CROSS-UTR-9911");
            assertThat(paymentRows + submissionRows).isEqualTo(1);

            if (submissionStatus == 201) {
                String winnerSubId = extractData(submissionResult).path("id").asText();
                mockMvc.perform(post("/payments/submissions/" + winnerSubId + "/confirm")
                                .header("Authorization", ownerAuth)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(objectMapper.writeValueAsString(Map.of("remarks", "Verified bank credit"))))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.status").value("CONFIRMED"));
            }

            UUID invoiceAUuid = UUID.fromString(invoiceAId);
            UUID invoiceBUuid = UUID.fromString(invoiceBId);
            UUID winningInvoiceUuid = manualStatus == 201 ? invoiceAUuid : invoiceBUuid;
            UUID losingInvoiceUuid = manualStatus == 201 ? invoiceBUuid : invoiceAUuid;

            assertThat(sql.queryForObject(
                    "SELECT COUNT(*) FROM payments WHERE invoice_id IN (?, ?)",
                    Integer.class, invoiceAUuid, invoiceBUuid))
                    .isEqualTo(1);
            assertThat(sql.queryForObject(
                    "SELECT SUM(paid_amount_paise) FROM rent_invoices WHERE id IN (?, ?)",
                    Long.class, invoiceAUuid, invoiceBUuid))
                    .isEqualTo(1200000L);
            assertThat(sql.queryForObject(
                    "SELECT paid_amount_paise FROM rent_invoices WHERE id = ?",
                    Long.class, winningInvoiceUuid))
                    .isEqualTo(1200000L);
            assertThat(sql.queryForObject(
                    "SELECT status FROM rent_invoices WHERE id = ?",
                    String.class, winningInvoiceUuid))
                    .isEqualTo("PAID");
            assertThat(sql.queryForObject(
                    "SELECT paid_amount_paise FROM rent_invoices WHERE id = ?",
                    Long.class, losingInvoiceUuid))
                    .isEqualTo(0L);
            assertThat(sql.queryForObject(
                    "SELECT status FROM rent_invoices WHERE id = ?",
                    String.class, losingInvoiceUuid))
                    .isEqualTo("ISSUED");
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

    private Callable<MvcResult> submitPaymentCall(
            String residentAccessToken,
            String invoiceId,
            String method,
            int amount,
            String utrReference,
            String idempotencyKey,
            CyclicBarrier barrier) throws Exception {
        String body = objectMapper.writeValueAsString(Map.of(
                "invoiceId", invoiceId,
                "paymentMethod", method,
                "amount", amount,
                "utrReference", utrReference,
                "idempotencyKey", idempotencyKey
        ));
        return () -> {
            barrier.await(10, TimeUnit.SECONDS);
            return mockMvc.perform(post("/payments/submissions")
                            .header("Authorization", "Bearer " + residentAccessToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andReturn();
        };
    }

    private Callable<MvcResult> recordManualPaymentCall(
            String ownerAuth,
            String invoiceId,
            String method,
            int amount,
            String referenceNumber,
            String idempotencyKey,
            CyclicBarrier barrier) throws Exception {
        String body = objectMapper.writeValueAsString(Map.of(
                "invoiceId", invoiceId,
                "paymentMethod", method,
                "amount", amount,
                "referenceNumber", referenceNumber,
                "idempotencyKey", idempotencyKey
        ));
        return () -> {
            barrier.await(10, TimeUnit.SECONDS);
            return mockMvc.perform(post("/payments")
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
        return findInvoiceIdByResident(generateMonthlyInvoices(ownerAuth, propertyId), residentUserId);
    }

    private JsonNode generateMonthlyInvoices(String ownerAuth, String propertyId) throws Exception {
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
        return extractData(genRes).path("generatedInvoices");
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
