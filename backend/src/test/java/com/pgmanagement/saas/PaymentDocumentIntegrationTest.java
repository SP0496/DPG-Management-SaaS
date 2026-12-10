package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.payment.entity.DocumentType;
import com.pgmanagement.saas.modules.payment.entity.PaymentDocument;
import com.pgmanagement.saas.modules.payment.gateway.EasebuzzHashUtil;
import com.pgmanagement.saas.modules.payment.gateway.EasebuzzHttpClient;
import com.pgmanagement.saas.modules.payment.repository.PaymentDocumentRepository;
import com.pgmanagement.saas.modules.payment.service.DocumentStorageService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PaymentDocumentIntegrationTest extends AbstractIntegrationTest {

    private static final String TEST_KEY = "TEST_EASEBUZZ_KEY";
    private static final String TEST_SALT = "TEST_EASEBUZZ_SALT";

    @MockBean
    private EasebuzzHttpClient easebuzzHttpClient;

    @SpyBean
    private DocumentStorageService documentStorageService;

    @Autowired
    private PaymentDocumentRepository paymentDocumentRepository;

    @Test
    void postPaymentOnlyPdfDocumentsGatePrePaymentAccessPreventDuplicatesAndEnforceIsolation() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        AuthSession owner2 = authenticateAllowlistedOwnerTwo();

        mockMvc.perform(put("/owners/me")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "businessName", "StayLedger Heritage PG",
                                "gstNumber", "29ABCDE1234F1Z5",
                                "address", "42 Residency Road",
                                "city", "Bengaluru",
                                "state", "Karnataka",
                                "postalCode", "560025"
                        ))))
                .andExpect(status().isOk());

        String propId = createProperty(owner1, "Heritage Living", "Bengaluru");
        mockMvc.perform(patch("/properties/" + propId + "/rent-config")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "defaultBillingDay", 5,
                                "gracePeriodDays", 3,
                                "lateFeeAmount", 0,
                                "gstEnabled", true,
                                "gstRateBps", 1200
                        ))))
                .andExpect(status().isOk());

        String roomId = createRoom(owner1, propId, "401", 4, "SINGLE", 10000);
        String bed1Id = addBed(owner1, roomId, "401-A");
        String bed2Id = addBed(owner1, roomId, "401-B");

        JsonNode res1 = onboardResident(owner1, "+919855000001", "Meera Nair");
        JsonNode res2 = onboardResident(owner1, "+919855000002", "Kabir Sen");

        createBooking(owner1, res1.path("userId").asText(), bed1Id, 10000);
        createBooking(owner1, res2.path("userId").asText(), bed2Id, 10000);

        AuthSession res1Session = authenticateWithFirebase("uid-meera", "+919855000001", null, null, null);
        AuthSession res2Session = authenticateWithFirebase("uid-kabir", "+919855000002", null, null, null);

        LocalDate billingMonth = LocalDate.now().withDayOfMonth(1);
        MvcResult genRes = mockMvc.perform(post("/invoices/generate-monthly")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billingMonth", billingMonth.toString(),
                                "propertyId", propId,
                                "utilityCharges", 0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode generated = extractData(genRes).path("generatedInvoices");
        String inv1Id = findInvoiceIdByResident(generated, res1.path("userId").asText());
        String inv2Id = findInvoiceIdByResident(generated, res2.path("userId").asText());

        // 1. Pre-payment invoice PDF access MUST BE BLOCKED for both Resident and Owner
        mockMvc.perform(get("/invoices/" + inv1Id + "/pdf")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/invoices/" + inv1Id + "/pdf")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isBadRequest());

        // 2. Initiate Easebuzz order -> while PENDING / PROCESSING / FAILED / CANCELLED, PDFs must stay blocked
        when(easebuzzHttpClient.postForm(contains("/payment/initiateLink"), anyMap()))
                .thenReturn("{\"status\":1,\"data\":\"EBZ_DOC_KEY_1\"}");

        MvcResult ord1Res = mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", inv1Id,
                                "paymentMethod", "UPI",
                                "idempotencyKey", "idem-doc-test-1"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String order1Id = extractData(ord1Res).path("id").asText();
        String txn1Id = extractData(ord1Res).path("merchantTxnId").asText();

        mockMvc.perform(get("/payments/gateway/orders/" + order1Id + "/invoice/pdf")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/payments/gateway/orders/" + order1Id + "/receipt/pdf")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isBadRequest());

        // Cancelled order must not generate any document
        MvcResult ord2Res = mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", inv2Id,
                                "paymentMethod", "CREDIT_CARD",
                                "idempotencyKey", "idem-doc-test-cancel"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String order2Id = extractData(ord2Res).path("id").asText();
        String txn2Id = extractData(ord2Res).path("merchantTxnId").asText();
        when(easebuzzHttpClient.postForm(contains("/transaction/v2.1/retrieve"), anyMap()))
                .thenReturn("{\"status\":true,\"msg\":[{\"txnid\":\"" + txn2Id + "\",\"status\":\"failed\",\"error_Message\":\"Bank declined\"}]}");
        mockMvc.perform(post("/payments/gateway/orders/" + order2Id + "/sync")
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("FAILED")));
        mockMvc.perform(get("/payments/gateway/orders/" + order2Id + "/receipt/pdf")
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isBadRequest());
        assertEquals(0, paymentDocumentRepository.findAllByPaymentOrderIdOrderByGeneratedAtDesc(UUID.fromString(order2Id)).size());

        // 3. Verified Easebuzz webhook confirms order 1 -> generates BOTH separate Paid Invoice PDF & Receipt PDF
        Map<String, String> validWebhook = new LinkedHashMap<>();
        validWebhook.put("key", TEST_KEY);
        validWebhook.put("txnid", txn1Id);
        validWebhook.put("amount", "10000.00");
        validWebhook.put("productinfo", "StayLedger Rent");
        validWebhook.put("firstname", "Meera Nair");
        validWebhook.put("email", "meera@example.com");
        validWebhook.put("udf1", order1Id);
        validWebhook.put("udf2", inv1Id);
        validWebhook.put("udf3", owner1.userId());
        validWebhook.put("status", "success");
        validWebhook.put("easepayid", "EBZ_DOC_PAY_1");
        validWebhook.put("bank_ref_num", "UTR_DOC_9988");
        validWebhook.put("mode", "UPI");
        validWebhook.put("hash", EasebuzzHashUtil.generateReverseHash(validWebhook, TEST_SALT));

        var webhookReq = post("/payments/gateway/webhooks/easebuzz").contentType(MediaType.APPLICATION_FORM_URLENCODED);
        validWebhook.forEach(webhookReq::param);
        mockMvc.perform(webhookReq)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("PROCESSED")));

        // Duplicate webhook replay must NOT create duplicate documents
        var dupReq = post("/payments/gateway/webhooks/easebuzz").contentType(MediaType.APPLICATION_FORM_URLENCODED);
        validWebhook.forEach(dupReq::param);
        mockMvc.perform(dupReq)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("DUPLICATE")));

        List<PaymentDocument> docsForOrder = paymentDocumentRepository
                .findAllByPaymentOrderIdOrderByGeneratedAtDesc(UUID.fromString(order1Id));
        assertEquals(2, docsForOrder.size());
        PaymentDocument invoiceDoc = docsForOrder.stream()
                .filter(d -> d.getDocumentType() == DocumentType.INVOICE_PDF)
                .findFirst().orElseThrow();
        PaymentDocument receiptDoc = docsForOrder.stream()
                .filter(d -> d.getDocumentType() == DocumentType.RECEIPT_PDF)
                .findFirst().orElseThrow();
        assertNotEquals(invoiceDoc.getDocumentNumber(), receiptDoc.getDocumentNumber());
        assertTrue(receiptDoc.getDocumentNumber().startsWith("REC-"));
        assertEquals(64, invoiceDoc.getSha256Checksum().length());
        assertEquals(64, receiptDoc.getSha256Checksum().length());

        // Verify Invoice PDF content & headers (download vs inline view)
        MvcResult invPdfRes = mockMvc.perform(get("/payments/gateway/orders/" + order1Id + "/invoice/pdf")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("attachment; filename=\"GrihaSutra_Invoice_")))
                .andReturn();
        String invPdfText = new String(invPdfRes.getResponse().getContentAsByteArray(), StandardCharsets.US_ASCII);
        assertTrue(invPdfText.startsWith("%PDF-"));
        assertTrue(invPdfText.contains("GRIHASUTRA - VERIFIED RENT INVOICE"));
        assertTrue(invPdfText.contains(invoiceDoc.getDocumentNumber()));
        assertTrue(invPdfText.contains("StayLedger Heritage PG"));
        assertTrue(invPdfText.contains("Meera Nair"));
        assertTrue(invPdfText.contains("UTR_DOC_9988"));
        assertTrue(invPdfText.contains("PAID"));

        // Verify Receipt PDF content & inline view disposition
        MvcResult rcptPdfRes = mockMvc.perform(get("/payments/gateway/orders/" + order1Id + "/receipt/pdf?inline=true")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("inline; filename=\"GrihaSutra_Receipt_REC-")))
                .andReturn();
        String rcptPdfText = new String(rcptPdfRes.getResponse().getContentAsByteArray(), StandardCharsets.US_ASCII);
        assertTrue(rcptPdfText.startsWith("%PDF-"));
        assertTrue(rcptPdfText.contains("GRIHASUTRA - OFFICIAL PAYMENT RECEIPT"));
        assertTrue(rcptPdfText.contains(receiptDoc.getDocumentNumber()));
        assertTrue(rcptPdfText.contains("SUCCESSFUL"));
        assertTrue(rcptPdfText.contains("UTR_DOC_9988"));

        // 4. Verified metadata endpoints & strict cross-Resident / cross-Owner isolation
        mockMvc.perform(get("/payments/documents/by-order/" + order1Id)
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(2)));

        mockMvc.perform(get("/payments/documents/" + invoiceDoc.getId() + "/pdf")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk());

        mockMvc.perform(get("/payments/documents/" + invoiceDoc.getId() + "/pdf")
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/payments/documents/" + invoiceDoc.getId() + "/pdf")
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/payments/documents")
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(0)));

        // A failed attempt leaves the checkout locked until the provider confirms expiry.
        when(easebuzzHttpClient.postForm(contains("/transaction/v2.1/retrieve"), anyMap()))
                .thenReturn(objectMapper.writeValueAsString(Map.of("status", true, "msg", new Object[]{
                        Map.of("txnid", txn2Id, "status", "expired")
                })));
        mockMvc.perform(post("/payments/gateway/orders/" + order2Id + "/sync")
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isOk());

        // 5. Partial Cash payment generates RECEIPT_PDF, but keeps INVOICE_PDF blocked until PAID;
        // once full payment completes, INVOICE_PDF is generated too
        String partialPayId = extractId(mockMvc.perform(post("/payments")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", inv2Id,
                                "paymentMethod", "CASH",
                                "amount", 4000,
                                "idempotencyKey", "idem-cash-part-1",
                                "referenceNumber", "CASH-PART-1"
                        ))))
                .andExpect(status().isCreated())
                .andReturn());

        mockMvc.perform(get("/payments/" + partialPayId + "/receipt/pdf")
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isOk());
        mockMvc.perform(get("/invoices/" + inv2Id + "/pdf")
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isBadRequest());

        String finalPayId = extractId(mockMvc.perform(post("/payments")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", inv2Id,
                                "paymentMethod", "UPI_MANUAL",
                                "amount", 6000,
                                "idempotencyKey", "idem-cash-part-2",
                                "referenceNumber", "UPI-FINAL-2"
                        ))))
                .andExpect(status().isCreated())
                .andReturn());

        mockMvc.perform(get("/payments/" + finalPayId + "/invoice/pdf")
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("GrihaSutra_Invoice_")));
    }

    @Test
    void storageFailureDoesNotReverseVerifiedPaymentAndRetryGeneratesDocuments() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        String propId = createProperty(owner1, "Resilient Docs PG", "Bengaluru");
        String roomId = createRoom(owner1, propId, "501", 5, "SINGLE", 8000);
        String bedId = addBed(owner1, roomId, "501-A");
        JsonNode res = onboardResident(owner1, "+919855000099", "Sanjay Rao");
        createBooking(owner1, res.path("userId").asText(), bedId, 8000);
        AuthSession resSession = authenticateWithFirebase("uid-sanjay", "+919855000099", null, null, null);

        MvcResult genRes = mockMvc.perform(post("/invoices/generate-monthly")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billingMonth", LocalDate.now().withDayOfMonth(1).toString(),
                                "propertyId", propId,
                                "utilityCharges", 0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String invoiceId = extractData(genRes).path("generatedInvoices").get(0).path("id").asText();

        when(easebuzzHttpClient.postForm(contains("/payment/initiateLink"), anyMap()))
                .thenReturn("{\"status\":1,\"data\":\"EBZ_RESILIENT_1\"}");
        MvcResult ordRes = mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + resSession.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", invoiceId,
                                "paymentMethod", "NET_BANKING",
                                "idempotencyKey", "idem-storage-fail-test"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String orderId = extractData(ordRes).path("id").asText();
        String txnId = extractData(ordRes).path("merchantTxnId").asText();

        // Simulate private document disk storage outage during verified payment webhook
        doThrow(new UncheckedIOException(new IOException("Simulated disk outage")))
                .when(documentStorageService).storePdf(anyString(), any(byte[].class));

        Map<String, String> webhook = new LinkedHashMap<>();
        webhook.put("key", TEST_KEY);
        webhook.put("txnid", txnId);
        webhook.put("amount", "8000.00");
        webhook.put("productinfo", "StayLedger Rent");
        webhook.put("firstname", "Sanjay Rao");
        webhook.put("email", "sanjay@example.com");
        webhook.put("udf1", orderId);
        webhook.put("udf2", invoiceId);
        webhook.put("udf3", owner1.userId());
        webhook.put("status", "success");
        webhook.put("easepayid", "EBZ_RES_PAY_1");
        webhook.put("bank_ref_num", "NB_REF_7788");
        webhook.put("mode", "NB");
        webhook.put("hash", EasebuzzHashUtil.generateReverseHash(webhook, TEST_SALT));

        var req = post("/payments/gateway/webhooks/easebuzz").contentType(MediaType.APPLICATION_FORM_URLENCODED);
        webhook.forEach(req::param);
        mockMvc.perform(req)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("PROCESSED")));

        // Verified payment & PAID invoice are preserved despite storage outage!
        mockMvc.perform(get("/invoices/" + invoiceId)
                        .header("Authorization", "Bearer " + resSession.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("PAID")));
        assertEquals(0, paymentDocumentRepository.findAllByPaymentOrderIdOrderByGeneratedAtDesc(UUID.fromString(orderId)).size());

        // Restore storage and invoke retry-pending -> both Invoice PDF & Receipt PDF recover cleanly
        reset(documentStorageService);
        mockMvc.perform(post("/payments/documents/retry-pending")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.recoveredCount", is(1)));

        assertEquals(2, paymentDocumentRepository.findAllByPaymentOrderIdOrderByGeneratedAtDesc(UUID.fromString(orderId)).size());
        mockMvc.perform(get("/invoices/" + invoiceId + "/pdf")
                        .header("Authorization", "Bearer " + resSession.accessToken()))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("GrihaSutra_Invoice_")));
        mockMvc.perform(get("/payments/gateway/orders/" + orderId + "/receipt/pdf")
                        .header("Authorization", "Bearer " + resSession.accessToken()))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("GrihaSutra_Receipt_REC-")));
    }

    private String findInvoiceIdByResident(JsonNode list, String residentUserId) {
        for (JsonNode node : list) {
            if (residentUserId.equals(node.path("residentId").asText())) {
                return node.path("id").asText();
            }
        }
        throw new AssertionError("Invoice not found for resident " + residentUserId);
    }

    private String createProperty(AuthSession owner, String name, String city) throws Exception {
        return extractId(mockMvc.perform(post("/properties")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", name,
                                "propertyType", "CO_LIVING",
                                "addressLine1", "100 Main Street",
                                "city", city,
                                "state", "Karnataka",
                                "postalCode", "560001",
                                "emergencyContact", "+919900001122",
                                "defaultBillingDay", 5,
                                "gracePeriodDays", 3,
                                "lateFeeAmount", 0
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String createRoom(
            AuthSession owner, String propertyId, String roomNumber, int floor, String sharingType, int rent) throws Exception {
        return extractId(mockMvc.perform(post("/rooms")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "propertyId", propertyId,
                                "roomNumber", roomNumber,
                                "floorNumber", floor,
                                "sharingType", sharingType,
                                "baseMonthlyRent", rent
                        ))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private String addBed(AuthSession owner, String roomId, String bedCode) throws Exception {
        return extractId(mockMvc.perform(post("/rooms/" + roomId + "/beds")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"bedCode\":\"" + bedCode + "\"}"))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private JsonNode onboardResident(AuthSession owner, String phone, String fullName) throws Exception {
        MvcResult res = mockMvc.perform(post("/residents")
                        .header("Authorization", "Bearer " + owner.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "phone", phone,
                                "fullName", fullName
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return extractData(res);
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
