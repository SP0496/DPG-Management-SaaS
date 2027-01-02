package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.payment.service.DocumentStorageService;
import org.springframework.boot.test.mock.mockito.SpyBean;
import static org.mockito.Mockito.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import com.pgmanagement.saas.modules.auth.otp.OtpService;
import com.pgmanagement.saas.modules.auth.sms.MockSmsProvider;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class VerifiedRentPaymentIntegrationTest extends BookingFixtureSupport {

    @Autowired JdbcTemplate sql;
    @SpyBean DocumentStorageService storage;
    @Autowired jakarta.persistence.EntityManager entityManager;
    @Autowired OtpService otp;
    @Autowired MockSmsProvider sms;

    @DynamicPropertySource
    static void testBankKey(DynamicPropertyRegistry properties) {
        byte[] key = new byte[32];
        new java.security.SecureRandom().nextBytes(key);
        properties.add("BANK_ENCRYPTION_KEY", () -> Base64.getEncoder().encodeToString(key));
    }

    @Test
    void reservationRequiresCreditAndSettlementUsesOnlyTheRefundablePortion() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        AuthSession other = authenticateAllowlistedOwnerTwo();
        String property = createProperty(owner, "Garden Court", "Bengaluru");
        String room = createRoom(owner, property, "205", 2, "DOUBLE", 9000);
        String bed = addBed(owner, room, "205-A");
        var profile = onboardResident(owner, "+919881000003", "Resident Three");
        String resident = profile.path("userId").asText();
        AuthSession tenant = authenticateEstablishedResident("uid-stay-three", "+919881000003", null);
        String auth = "Bearer " + owner.accessToken();
        String occupant = "Bearer " + tenant.accessToken();
        var body = new java.util.HashMap<String, Object>(Map.of("residentId", resident, "bedId", bed,
                "checkInDate", "2024-02-14", "agreedMonthlyRent", 9000, "securityDepositAmount", 9000,
                "includeJoiningDay", false, "reserve", true, "refundableDepositPaise", 910000));
        mockMvc.perform(post("/bookings").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body))).andExpect(status().isBadRequest());
        body.put("refundableDepositPaise", 800000);
        mockMvc.perform(post("/bookings").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body))).andExpect(status().isConflict());
        verifyIdentity(auth, occupant, profile.path("id").asText());
        String id = extractId(mockMvc.perform(post("/bookings").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.status", is("PENDING"))).andReturn());
        String path = "/bookings/" + id + "/stay";
        mockMvc.perform(get(path).header("Authorization", occupant))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.joiningRentPaise", is(465517)))
                .andExpect(jsonPath("$.data.depositPaise", is(900000)))
                .andExpect(jsonPath("$.data.refundableDepositPaise", is(800000)));
        mockMvc.perform(get(path).header("Authorization", "Bearer " + other.accessToken()))
                .andExpect(status().isNotFound());
        String proof = objectMapper.writeValueAsString(Map.of("reference", "BANK-CREDIT-THREE", "paymentMethod", "IMPS"));
        mockMvc.perform(post(path + "/activate").header("Authorization", occupant)
                .contentType(MediaType.APPLICATION_JSON).content(proof)).andExpect(status().isForbidden());
        mockMvc.perform(post(path + "/activate").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(proof)).andExpect(status().isConflict());
        String terms = objectMapper.writeValueAsString(Map.of("checkInDate", "2024-02-14",
                "joiningRentPaise", 465517, "depositPaise", 900000, "refundableDepositPaise", 800000));
        mockMvc.perform(post(path + "/confirm-joining").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(terms)).andExpect(status().isForbidden());
        mockMvc.perform(post(path + "/confirm-joining").header("Authorization", occupant)
                .contentType(MediaType.APPLICATION_JSON).content(terms.replace("465517", "465516")))
                .andExpect(status().isConflict());
        for (int attempt = 0; attempt < 2; attempt++) {
            mockMvc.perform(post(path + "/confirm-joining").header("Authorization", occupant)
                    .contentType(MediaType.APPLICATION_JSON).content(terms)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.joiningConfirmed", is(true)))
                    .andExpect(jsonPath("$.data.accommodation.bedCode", is("205-A")))
                    .andExpect(jsonPath("$.data.history", hasSize(2)));
        }
        assertEquals("RESERVED", sql.queryForObject("SELECT status FROM beds WHERE id=?", String.class, UUID.fromString(bed)));
        // A document outage must not roll back verified rent or permit a second credit.
        doThrow(new java.io.UncheckedIOException(new java.io.IOException("Test storage outage")))
                .when(storage).storePdf(anyString(), any(byte[].class));
        for (int attempt = 0; attempt < 2; attempt++) {
            mockMvc.perform(post(path + "/activate").header("Authorization", auth)
                    .contentType(MediaType.APPLICATION_JSON).content(proof)).andExpect(status().isOk());
        }
        assertEquals("IMPS", sql.queryForObject("SELECT payment_method FROM payments WHERE reference_number=?", String.class, "BANK-CREDIT-THREE"));
        assertEquals("OCCUPIED", sql.queryForObject("SELECT status FROM beds WHERE id=?", String.class, UUID.fromString(bed)));
        assertEquals(1, sql.queryForObject("SELECT count(*) FROM payments WHERE reference_number=?", Integer.class, "BANK-CREDIT-THREE"));
        UUID paymentId = sql.queryForObject("SELECT id FROM payments WHERE reference_number=?", UUID.class,
                "BANK-CREDIT-THREE");
        String countDocuments = "SELECT count(*) FROM payment_documents WHERE payment_id=?";
        assertEquals(0, sql.queryForObject(countDocuments, Integer.class, paymentId));
        mockMvc.perform(get("/payments/" + paymentId + "/receipt/pdf").header("Authorization", "Bearer " + other.accessToken()))
                .andExpect(status().is4xxClientError());
        reset(storage);
        for (int recovered : List.of(1, 0)) {
            mockMvc.perform(post("/payments/documents/retry-pending").header("Authorization", auth))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.recoveredCount", is(recovered)));
        }
        entityManager.flush();
        assertEquals(2, sql.queryForObject(countDocuments, Integer.class, paymentId));
        mockMvc.perform(get("/payments/" + paymentId + "/receipt/pdf").header("Authorization", occupant))
                .andExpect(status().isOk()).andExpect(header().string("Content-Type", containsString("application/pdf")));
        String config = "/properties/" + property + "/rent-config";
        String policy = objectMapper.writeValueAsString(Map.of("defaultBillingDay", 5, "gracePeriodDays", 3,
                "lateFeeAmount", 250, "noticePeriodDays", 45, "noticeDeadlineDay", 10));
        mockMvc.perform(patch(config).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content(policy.replace("45", "99"))).andExpect(status().isBadRequest());
        mockMvc.perform(patch(config).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content(policy)).andExpect(status().isOk()).andExpect(jsonPath("$.data.noticePeriodDays", is(45)));
        var departure = LocalDate.now(java.time.ZoneId.of("Asia/Kolkata")).plusMonths(1).withDayOfMonth(5);
        String notice = objectMapper.writeValueAsString(Map.of("expectedCheckOutDate", departure.toString()));
        mockMvc.perform(patch("/bookings/" + id + "/notice").header("Authorization", occupant)
                .contentType(MediaType.APPLICATION_JSON).content(notice)).andExpect(status().isOk());
        mockMvc.perform(post(path + "/review").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(notice)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.noticeApproved", is(true)))
                .andExpect(jsonPath("$.data.noticeDueDate", is(departure.minusDays(45).toString())));
        String checkout = "/bookings/" + id + "/checkout";
        mockMvc.perform(patch(checkout).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("actualCheckOutDate", LocalDate.now().plusDays(5).toString()))))
                .andExpect(status().isBadRequest());
        assertEquals("OCCUPIED", sql.queryForObject("SELECT status FROM beds WHERE id=?", String.class, UUID.fromString(bed)));
        mockMvc.perform(patch(checkout).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content("{}")).andExpect(status().isOk()).andExpect(jsonPath("$.data.depositStatus", is("PAID")));
        entityManager.flush();
        assertEquals("VACANT", sql.queryForObject("SELECT status FROM beds WHERE id=?", String.class, UUID.fromString(bed)));
        String deductions = objectMapper.writeValueAsString(Map.of("deductions",
                List.of(Map.of("reason", "Replacement key", "amountPaise", 15000))));
        mockMvc.perform(post(path + "/settle").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(deductions)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.refundPaise", is(785000))).andExpect(jsonPath("$.data.deductions", hasSize(1)));
        mockMvc.perform(post(path + "/settle").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(deductions)).andExpect(status().isConflict());
        mockMvc.perform(post(path + "/refund").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(Map.of("reference","REFUND-THREE"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.refundReference", is("REFUND-THREE")));
        mockMvc.perform(post(path + "/refund").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(proof)).andExpect(status().isConflict());
    }

    @Test
    void additionalCheckoutCreditDoesNotCountAsRentOrChangeOriginalAssessment() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String auth = "Bearer " + owner.accessToken();
        String property = createProperty(owner, "Garden Court", "Bengaluru");
        String room = createRoom(owner, property, "205", 2, "DOUBLE", 9000);
        String bed = addBed(owner, room, "205-A");
        String resident = onboardResident(owner, "+919881000004", "Resident Four").path("userId").asText();
        String path = "/bookings/" + createBooking(owner, resident, bed, 9000);
        mockMvc.perform(patch(path + "/checkout").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isOk());
        String inspection = objectMapper.writeValueAsString(Map.of("deductions",
                List.of(Map.of("reason", "Repairs", "amountPaise", 1801900))));
        mockMvc.perform(post(path + "/stay/settle").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(inspection)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.refundPaise", is(0))).andExpect(jsonPath("$.data.additionalDuePaise", is(1900)));
        String proof = objectMapper.writeValueAsString(Map.of("paymentMethod", "CASH", "amountPaise", 1900,
                "reference", "CASH-SETTLE"));
        String credit = path + "/stay/settlement-credit";
        mockMvc.perform(post(credit).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content(proof.replace("1900", "1899"))).andExpect(status().isConflict());
        for (int attempt = 0; attempt < 2; attempt++) {
            mockMvc.perform(post(credit).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                    .content(proof)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.settlementCreditReference", is("CASH-SETTLE")))
                    .andExpect(jsonPath("$.data.additionalDuePaise", is(1900)));
        }
        mockMvc.perform(post(credit).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content(proof.replace("CASH-SETTLE", "ANOTHER"))).andExpect(status().isConflict());
        entityManager.flush();
        assertEquals(0, sql.queryForObject("SELECT count(*) FROM payments WHERE reference_number=?", Integer.class, "CASH-SETTLE"));
    }

    @Test
    void completeVerifiedDirectPaymentFlowPdfDownloadsNotificationsAndFilters() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        AuthSession owner2 = authenticateAllowlistedOwnerTwo();

        mockMvc.perform(put("/owners/me")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "businessName", "Emerald Living PG"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bankAccountNumber").doesNotExist());

        String propId = createProperty(owner1, "Emerald Heights", "Bengaluru");
        String roomId = createRoom(owner1, propId, "302", 3, "DOUBLE", 12000);
        String bedAId = addBed(owner1, roomId, "302-A");
        String bedBId = addBed(owner1, roomId, "302-B");

        JsonNode res1 = onboardResident(owner1, "+919881000001", "Vikram Nair");
        JsonNode res2 = onboardResident(owner1, "+919881000002", "Kiran Rao");

        String booking1Id = createBooking(owner1, res1.path("userId").asText(), bedAId, 12000);
        createBooking(owner1, res2.path("userId").asText(), bedBId, 12000);

        AuthSession res1Session = authenticateEstablishedResident("uid-vikram", "+919881000001", null);
        AuthSession res2Session = authenticateEstablishedResident("uid-kiran", "+919881000002", null);

        // 1. Generate monthly invoices (fixed rent 12000 + additional charges 650 = 12650, stored in integer paise)
        LocalDate currentMonth = LocalDate.now().withDayOfMonth(1);
        MvcResult genRes = mockMvc.perform(post("/invoices/generate-monthly")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billingMonth", currentMonth.toString(),
                                "propertyId", propId,
                                "utilityCharges", 650,
                                "notes", "Monthly rent + water/power"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.createdCount", is(2)))
                .andReturn();

        JsonNode generatedList = objectMapper.readTree(genRes.getResponse().getContentAsString())
                .path("data").path("generatedInvoices");
        String res1InvoiceId = findInvoiceIdByResident(generatedList, res1.path("userId").asText());
        String res2InvoiceId = findInvoiceIdByResident(generatedList, res2.path("userId").asText());

        // 2. Resident fetches invoice & owner direct payment details
        mockMvc.perform(get("/payments/resident/checkout-details/" + res1InvoiceId)
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.fixedMonthlyRentPaise", is(1200000)))
                .andExpect(jsonPath("$.data.additionalChargesPaise", is(65000)))
                .andExpect(jsonPath("$.data.totalAmountPaise", is(1265000)))
                .andExpect(jsonPath("$.data.outstandingAmountPaise", is(1265000)))
                .andExpect(jsonPath("$.data.upiDeepLink").doesNotExist())
                .andExpect(jsonPath("$.data.bankAccountNumber").doesNotExist())
                .andExpect(jsonPath("$.data.bankVerificationAvailable", is(false)))
                .andExpect(jsonPath("$.data.items", hasSize(2)));

        String bankPath = "/owners/me/bank";
        String ownerAuth = "Bearer " + owner1.accessToken();
        String residentAuth = "Bearer " + res1Session.accessToken();
        mockMvc.perform(get(bankPath).header("Authorization", residentAuth)).andExpect(status().isForbidden());
        String challenge = otp.requestBankOtp(owner1.phone()).challengeId();
        String number = "123456789012";
        var details = new java.util.HashMap<>(Map.of("accountHolder","Test Holder", "accountType","SAVINGS",
                "bankName","Test Bank", "accountNumber",number,"confirmAccountNumber","000000000",
                "ifsc","TEST0001234", "upiId","example@bank", "challengeId",challenge,"otp",sms.getLastSentOtp(owner1.phone())));
        mockMvc.perform(put(bankPath).header("Authorization",ownerAuth).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(details))).andExpect(status().isBadRequest());
        details.put("confirmAccountNumber",number);
        mockMvc.perform(put(bankPath).header("Authorization",ownerAuth).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(details))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.verified", is(false))).andExpect(jsonPath("$.data.accountNumber", is("****9012")));
        String encrypted = sql.queryForObject("SELECT encrypted_details FROM owner_bank_revisions WHERE owner_id=?",
                String.class,UUID.fromString(owner1.userId()));
        assertTrue(!encrypted.contains(number) && !encrypted.contains("example@bank"));
        mockMvc.perform(get(bankPath).header("Authorization","Bearer " + owner2.accessToken())).andExpect(status().isNotFound());
        String checkout = "/payments/resident/checkout-details/" + res1InvoiceId;
        mockMvc.perform(post(checkout).header("Authorization",residentAuth)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.upiDeepLink").doesNotExist());
        // External verification fixture only. Owners cannot set the verification fields through the API.
        sql.update("UPDATE owner_bank_revisions SET verified_at=CURRENT_TIMESTAMP,verification_reference=? WHERE owner_id=?",
                "fixture-validation", UUID.fromString(owner1.userId()));
        JsonNode intent = extractData(mockMvc.perform(post(checkout).header("Authorization",residentAuth))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.upiDeepLink",containsString("example%40bank")))
                .andExpect(jsonPath("$.data.upiDeepLink",containsString("am=12650.00")))
                .andExpect(jsonPath("$.data.bankAccountNumber").doesNotExist()).andReturn());
        String reference = intent.path("intentReference").asText();
        mockMvc.perform(post(checkout).header("Authorization",residentAuth)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.intentReference", is(reference)));
        mockMvc.perform(post(checkout).header("Authorization","Bearer " + res2Session.accessToken()))
                .andExpect(status().isNotFound());

        // 3. Resident submits UPI Intent payment -> strictly PENDING_VERIFICATION (NEVER auto-confirmed!)
        MvcResult submitUpiRes = mockMvc.perform(post("/payments/submissions")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res1InvoiceId,
                                "paymentMethod", "UPI_INTENT",
                                "amount", 12650,
                                "utrReference", "UTR431988123456",
                                "intentReference", reference,
                                "payerUpiId", "vikram@okaxis",
                                "payerName", "Vikram Nair",
                                "paymentDate", LocalDate.now().toString(),
                                "idempotencyKey", "idem-vikram-1",
                                "notes", "Paid via UPI intent"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status", is("PENDING_VERIFICATION")))
                .andExpect(jsonPath("$.data.amountPaise", is(1265000)))
                .andExpect(jsonPath("$.data.receiptNumber").doesNotExist())
                .andReturn();

        String sub1Id = objectMapper.readTree(submitUpiRes.getResponse().getContentAsString()).path("data").path("id").asText();

        // Resident cannot submit tampered overpayment (> remaining balance) or manipulate rent/invoices
        mockMvc.perform(post("/payments/submissions")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res2InvoiceId,
                                "paymentMethod", "NEFT",
                                "amount", 99999,
                                "utrReference", "TAMPER123456",
                                "idempotencyKey", "idem-tamper-amt"
                        ))))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/invoices/generate-monthly")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billingMonth", currentMonth.toString(),
                                "propertyId", propId
                        ))))
                .andExpect(status().isForbidden());

        // 5. While PENDING_VERIFICATION, invoice balance must NOT drop and paid receipt PDF must fail!
        mockMvc.perform(get("/invoices/" + res1InvoiceId)
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("ISSUED")))
                .andExpect(jsonPath("$.data.paidAmount", is(0)));

        mockMvc.perform(get("/payments/submissions/" + sub1Id + "/receipt/pdf")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isBadRequest());

        // The same credit must not be posted independently by an owner as a desk payment.
        mockMvc.perform(post("/payments").header("Authorization", ownerAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res1InvoiceId, "paymentMethod", "UPI_MANUAL",
                                "amount", 12650, "referenceNumber", "utr431988123456",
                                "idempotencyKey", "manual-duplicate"))))
                .andExpect(status().isConflict());

        // 9. Idempotency replay returns same submission; duplicate UTR with new idempotency key fails (409)
        mockMvc.perform(post("/payments/submissions")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res1InvoiceId,
                                "paymentMethod", "UPI_INTENT",
                                "amount", 12650,
                                "utrReference", "UTR431988123456",
                                "idempotencyKey", "idem-vikram-1"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.id", is(sub1Id)));

        mockMvc.perform(post("/payments/submissions")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res2InvoiceId,
                                "paymentMethod", "NEFT",
                                "amount", 12650,
                                "utrReference", "utr431988123456",
                                "bankName", "HDFC Bank",
                                "idempotencyKey", "idem-kiran-dup-utr"
                        ))))
                .andExpect(status().isConflict());

        // 4. Resident 2 submits NEFT bank transfer with fresh UTR -> PENDING_VERIFICATION
        MvcResult submitNeftRes = mockMvc.perform(post("/payments/submissions")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res2InvoiceId,
                                "paymentMethod", "NEFT",
                                "amount", 12650,
                                "utrReference", "NEFT9900112233",
                                "bankName", "HDFC Bank",
                                "paymentDate", LocalDate.now().toString(),
                                "idempotencyKey", "idem-kiran-neft-1"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status", is("PENDING_VERIFICATION")))
                .andReturn();
        String sub2Id = objectMapper.readTree(submitNeftRes.getResponse().getContentAsString()).path("data").path("id").asText();

        // 6. Owner notification received, unread count accurate, mark as read works
        mockMvc.perform(get("/notifications/unread-count")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", is(2)));

        MvcResult ownerNotifRes = mockMvc.perform(get("/notifications")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(2)))
                .andExpect(jsonPath("$.data[0].targetType", is("PAYMENT_SUBMISSION")))
                .andExpect(jsonPath("$.data[0].transactionSubmissionId", notNullValue()))
                .andExpect(jsonPath("$.data[0].read", is(false)))
                .andReturn();

        String firstNotifId = objectMapper.readTree(ownerNotifRes.getResponse().getContentAsString())
                .path("data").get(0).path("id").asText();

        mockMvc.perform(patch("/notifications/" + firstNotifId + "/read")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.read", is(true)));

        // 14 & 15. Strict isolation checks (resident cannot confirm/reject; resident2 cannot see res1; owner2 isolated)
        mockMvc.perform(post("/payments/submissions/" + sub1Id + "/confirm")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/payments/submissions/" + sub1Id)
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/payments/resident/checkout-details/" + res1InvoiceId)
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/payments/submissions/" + sub1Id + "/confirm")
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/payments/ledger")
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(0)));

        // 7. Owner confirms submission 1 -> CONFIRMED, invoice becomes PAID, receipt issued, dashboard & ledger updated
        MvcResult confirmRes = mockMvc.perform(post("/payments/submissions/" + sub1Id + "/confirm")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"remarks\":\"Verified against ICICI bank statement\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("CONFIRMED")))
                .andExpect(jsonPath("$.data.receiptNumber", notNullValue()))
                .andExpect(jsonPath("$.data.remainingBalancePaise", is(0)))
                .andExpect(jsonPath("$.data.verificationSource", is("OWNER_MANUAL_RECONCILIATION")))
                .andReturn();
        mockMvc.perform(post("/payments/submissions/" + sub1Id + "/confirm")
                        .header("Authorization", ownerAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("remarks", "Verified bank credit"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.receiptNumber", is(extractData(confirmRes).path("receiptNumber").asText())));
        assertEquals(1, sql.queryForObject("SELECT count(*) FROM payments WHERE invoice_id=?", Integer.class,
                UUID.fromString(res1InvoiceId)));
        String payment1Id = objectMapper.readTree(confirmRes.getResponse().getContentAsString())
                .path("data").path("paymentId").asText();

        mockMvc.perform(get("/invoices/" + res1InvoiceId)
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("PAID")))
                .andExpect(jsonPath("$.data.balanceDue", is(0)));

        mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.expectedMonthlyRent", is(24000)))
                .andExpect(jsonPath("$.data.collectedThisMonth", is(12650)))
                .andExpect(jsonPath("$.data.pendingRentTotal", is(12650)))
                .andExpect(jsonPath("$.data.paidResidentsCount", is(1)))
                .andExpect(jsonPath("$.data.pendingResidentsCount", is(1)))
                .andExpect(jsonPath("$.data.pendingVerificationCount", is(1)));

        mockMvc.perform(get("/payments/ledger")
                        .param("propertyId", propId)
                        .param("floorNumber", "3")
                        .param("roomNumber", "302")
                        .param("status", "CONFIRMED")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].referenceNumber", is("UTR431988123456")))
                .andExpect(jsonPath("$.data[0].residentName", is("Vikram Nair")));

        // 8. Owner rejects submission 2 -> REJECTED; balance unpaid; resident 2 retries with valid UTR and gets confirmed
        mockMvc.perform(post("/payments/submissions/" + sub2Id + "/reject")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"UTR not matched in today NEFT batch\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("REJECTED")));

        mockMvc.perform(get("/payments/submissions/" + sub2Id + "/receipt/pdf")
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isBadRequest());

        MvcResult retryRes = mockMvc.perform(post("/payments/submissions")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res2InvoiceId,
                                "paymentMethod", "IMPS",
                                "amount", 12650,
                                "utrReference", "IMPS7788990011",
                                "bankName", "HDFC Bank",
                                "idempotencyKey", "idem-kiran-retry-2"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status", is("PENDING_VERIFICATION")))
                .andReturn();
        String retrySub2Id = objectMapper.readTree(retryRes.getResponse().getContentAsString()).path("data").path("id").asText();

        mockMvc.perform(post("/payments/submissions/" + retrySub2Id + "/confirm")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"remarks\":\"Verified IMPS credit\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("CONFIRMED")));

        // 12 & 13. Invoice PDF & Receipt PDF download produce real %PDF bytes (and block cross-resident access)
        MvcResult invoicePdfRes = mockMvc.perform(get("/invoices/" + res1InvoiceId + "/pdf")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", containsString("application/pdf")))
                .andReturn();
        byte[] invPdfBytes = invoicePdfRes.getResponse().getContentAsByteArray();
        assertTrue(invPdfBytes.length > 200);
        assertEquals("%PDF-", new String(invPdfBytes, 0, 5, StandardCharsets.US_ASCII));

        MvcResult receiptPdfRes = mockMvc.perform(get("/payments/submissions/" + sub1Id + "/receipt/pdf")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", containsString("application/pdf")))
                .andReturn();
        byte[] rcptPdfBytes = receiptPdfRes.getResponse().getContentAsByteArray();
        assertTrue(rcptPdfBytes.length > 200);
        assertEquals("%PDF-", new String(rcptPdfBytes, 0, 5, StandardCharsets.US_ASCII));

        mockMvc.perform(get("/payments/" + payment1Id + "/receipt/pdf")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", containsString("application/pdf")));

        mockMvc.perform(get("/invoices/" + res1InvoiceId + "/pdf")
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isNotFound());

        // 10 & 11. Room base rent hike does NOT change active resident's fixed agreed rent; effective-date revision does after acceptance
        mockMvc.perform(put("/rooms/" + roomId)
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "propertyId", propId,
                                "roomNumber", "302",
                                "floorNumber", 3,
                                "sharingType", "DOUBLE",
                                "baseMonthlyRent", 15500,
                                "hasAttachedBathroom", true,
                                "hasBalcony", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.baseMonthlyRent", is(15500)));

        LocalDate nextMonth = currentMonth.plusMonths(1);
        MvcResult nextMonthGen = mockMvc.perform(post("/invoices/generate-monthly")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billingMonth", nextMonth.toString(),
                                "propertyId", propId,
                                "utilityCharges", 0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode nextMonthInvoices = objectMapper.readTree(nextMonthGen.getResponse().getContentAsString())
                .path("data").path("generatedInvoices");
        assertEquals(1200000L, nextMonthInvoices.get(0).path("baseRentPaise").asLong());

        // Propose rent revision effective 2 months from now + resident accepts -> future invoice uses revised rent
        LocalDate effectiveMonth = currentMonth.plusMonths(2);
        MvcResult propRevRes = mockMvc.perform(post("/bookings/" + booking1Id + "/rent-revisions")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "proposedMonthlyRent", 13200,
                                "effectiveDate", effectiveMonth.toString(),
                                "reason", "Annual 10% renewal increment"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status", is("PENDING_RESIDENT_ACCEPTANCE")))
                .andReturn();
        String revisionId = objectMapper.readTree(propRevRes.getResponse().getContentAsString())
                .path("data").path("id").asText();

        mockMvc.perform(post("/bookings/rent-revisions/" + revisionId + "/respond")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accept\":true,\"remarks\":\"Agreed for renewal\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("ACCEPTED")));

        MvcResult effMonthGen = mockMvc.perform(post("/invoices/generate-monthly")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billingMonth", effectiveMonth.toString(),
                                "propertyId", propId,
                                "utilityCharges", 0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode effInvoices = objectMapper.readTree(effMonthGen.getResponse().getContentAsString())
                .path("data").path("generatedInvoices");
        String vikramEffInvId = findInvoiceIdByResident(effInvoices, res1.path("userId").asText());
        mockMvc.perform(get("/invoices/" + vikramEffInvId)
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.baseRentPaise", is(1320000)));
    }

    @Test
    void confirmSubmissionEnforcesValidRemarksLengthAndRetainsServiceChecks() throws Exception {
        AuthSession owner = authenticateAllowlistedOwnerOne();
        String ownerAuth = "Bearer " + owner.accessToken();

        // 1. Remarks > 500 chars must fail Bean Validation (@Valid) before service logic.
        String tooLongRemarks = "a".repeat(501);
        mockMvc.perform(post("/payments/submissions/" + UUID.randomUUID() + "/confirm")
                        .header("Authorization", ownerAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("remarks", tooLongRemarks))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success", is(false)))
                .andExpect(jsonPath("$.message", is("Input validation failed for one or more fields")))
                .andExpect(jsonPath("$.errors", hasSize(1)))
                .andExpect(jsonPath("$.errors[0].field", is("remarks")))
                .andExpect(jsonPath("$.errors[0].message", is("Remarks cannot exceed 500 characters")));

        // 2. Minimal pending submission fixture to verify retained service-layer checks & idempotent replay.
        String propId = createProperty(owner, "Validation Heights", "Bengaluru");
        String roomId = createRoom(owner, propId, "101", 1, "SINGLE", 10000);
        String bedId = addBed(owner, roomId, "101-A");
        JsonNode resident = onboardResident(owner, "+919881000009", "Validation Resident");
        String residentUserId = resident.path("userId").asText();
        createBooking(owner, residentUserId, bedId, 10000);
        AuthSession residentSession = authenticateEstablishedResident("uid-validation-res", "+919881000009", null);

        LocalDate currentMonth = LocalDate.now().withDayOfMonth(1);
        MvcResult genRes = mockMvc.perform(post("/invoices/generate-monthly")
                        .header("Authorization", ownerAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billingMonth", currentMonth.toString(),
                                "propertyId", propId,
                                "utilityCharges", 0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String invoiceId = findInvoiceIdByResident(
                objectMapper.readTree(genRes.getResponse().getContentAsString())
                        .path("data").path("generatedInvoices"),
                residentUserId);

        MvcResult submitRes = mockMvc.perform(post("/payments/submissions")
                        .header("Authorization", "Bearer " + residentSession.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", invoiceId,
                                "paymentMethod", "NEFT",
                                "amount", 10000,
                                "utrReference", "UTRVAL500123",
                                "idempotencyKey", "idem-val-500-1"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status", is("PENDING_VERIFICATION")))
                .andReturn();
        String subId = extractData(submitRes).path("id").asText();

        // Omitted body still rejected by service guard.
        mockMvc.perform(post("/payments/submissions/" + subId + "/confirm")
                        .header("Authorization", ownerAuth))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", is("Add a bank credit verification remark before confirming")));

        // Short remarks (< 3 chars) still rejected by service guard.
        mockMvc.perform(post("/payments/submissions/" + subId + "/confirm")
                        .header("Authorization", ownerAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("remarks", "ok"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", is("Add a bank credit verification remark before confirming")));

        // 3. Valid remark confirms once; replay remains idempotent with same receiptNumber and 1 payment row.
        MvcResult firstConfirm = mockMvc.perform(post("/payments/submissions/" + subId + "/confirm")
                        .header("Authorization", ownerAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("remarks", "Verified bank credit"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("CONFIRMED")))
                .andExpect(jsonPath("$.data.receiptNumber", notNullValue()))
                .andReturn();
        String receiptNumber = extractData(firstConfirm).path("receiptNumber").asText();

        mockMvc.perform(post("/payments/submissions/" + subId + "/confirm")
                        .header("Authorization", ownerAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("remarks", "Verified bank credit"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("CONFIRMED")))
                .andExpect(jsonPath("$.data.receiptNumber", is(receiptNumber)));

        assertEquals(1, sql.queryForObject(
                "SELECT count(*) FROM payments WHERE invoice_id=?",
                Integer.class,
                UUID.fromString(invoiceId)));
    }

    private String findInvoiceIdByResident(JsonNode listNode, String residentUserId) {
        for (JsonNode item : listNode) {
            if (residentUserId.equals(item.path("residentId").asText())) {
                return item.path("id").asText();
            }
        }
        throw new IllegalStateException("Invoice not found for resident " + residentUserId);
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
}
