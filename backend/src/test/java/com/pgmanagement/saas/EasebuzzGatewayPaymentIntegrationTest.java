package com.pgmanagement.saas;

import com.fasterxml.jackson.databind.JsonNode;
import com.pgmanagement.saas.modules.payment.gateway.EasebuzzHashUtil;
import com.pgmanagement.saas.modules.payment.gateway.EasebuzzHttpClient;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class EasebuzzGatewayPaymentIntegrationTest extends AbstractIntegrationTest {

    private static final String TEST_KEY = "TEST_EASEBUZZ_KEY";
    private static final String TEST_SALT = "TEST_EASEBUZZ_SALT";

    @MockBean
    private EasebuzzHttpClient easebuzzHttpClient;

    @Test
    void completeEasebuzzGatewayFlowWebhookVerificationIdempotencyRefundReconciliationAndMultiOwnerIsolation() throws Exception {
        AuthSession owner1 = authenticateAllowlistedOwnerOne();
        AuthSession owner2 = authenticateAllowlistedOwnerTwo();

        // 1. Owner 1 configures Easebuzz Slices split label & checks gateway status
        mockMvc.perform(put("/owners/me/gateway-config")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "gatewaySplitLabel", "owner_emerald_pg",
                                "gatewaySubMerchantId", "SUB_EMERALD_1",
                                "gatewaySlicesEnabled", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.provider", is("EASEBUZZ")))
                .andExpect(jsonPath("$.data.gatewaySplitLabel", is("owner_emerald_pg")))
                .andExpect(jsonPath("$.data.gatewaySlicesEnabled", is(true)));

        // Create Owner 1 property, room, bed, resident, booking, and invoice
        String propId = createProperty(owner1, "Emerald Gateway PG", "Bengaluru");
        String roomId = createRoom(owner1, propId, "201", 2, "SINGLE", 11000);
        String bed1Id = addBed(owner1, roomId, "201-A");
        String bed2Id = addBed(owner1, roomId, "201-B");

        JsonNode res1 = onboardResident(owner1, "+919877000001", "Ananya Verma");
        JsonNode res2 = onboardResident(owner1, "+919877000002", "Rohan Iyer");

        createBooking(owner1, res1.path("userId").asText(), bed1Id, 11000);
        createBooking(owner1, res2.path("userId").asText(), bed2Id, 11000);

        AuthSession res1Session = authenticateWithFirebase("uid-ananya", "+919877000001", null, null, null);
        AuthSession res2Session = authenticateWithFirebase("uid-rohan", "+919877000002", null, null, null);

        LocalDate billingMonth = LocalDate.now().withDayOfMonth(1);
        MvcResult genRes = mockMvc.perform(post("/invoices/generate-monthly")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billingMonth", billingMonth.toString(),
                                "propertyId", propId,
                                "utilityCharges", 500
                        ))))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode generated = extractData(genRes).path("generatedInvoices");
        String res1InvoiceId = findInvoiceIdByResident(generated, res1.path("userId").asText());
        String res2InvoiceId = findInvoiceIdByResident(generated, res2.path("userId").asText());

        // 2. Resident 1 fetches locked payment summary (server-derived payable amount = 11500)
        mockMvc.perform(get("/payments/gateway/resident/summary/" + res1InvoiceId)
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.residentName", is("Ananya Verma")))
                .andExpect(jsonPath("$.data.propertyName", is("Emerald Gateway PG")))
                .andExpect(jsonPath("$.data.roomNumber", is("201")))
                .andExpect(jsonPath("$.data.outstandingAmountPaise", is(1150000)))
                .andExpect(jsonPath("$.data.provider", is("EASEBUZZ")))
                .andExpect(jsonPath("$.data.supportedMethods", hasSize(4)));

        // Resident 2 cannot access Resident 1's summary (IDOR blocked)
        mockMvc.perform(get("/payments/gateway/resident/summary/" + res1InvoiceId)
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isNotFound());

        // 3. Create Easebuzz order with idempotency key
        when(easebuzzHttpClient.postForm(contains("/payment/initiateLink"), anyMap()))
                .thenReturn("{\"status\":1,\"data\":\"EBZ_ACCESS_KEY_999\"}");

        MvcResult orderRes = mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res1InvoiceId,
                                "paymentMethod", "UPI",
                                "upiApp", "GPAY",
                                "idempotencyKey", "idem-gw-ananya-1"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status", is("PENDING")))
                .andExpect(jsonPath("$.data.amountPaise", is(1150000)))
                .andExpect(jsonPath("$.data.checkoutUrl", containsString("/pay/EBZ_ACCESS_KEY_999")))
                .andReturn();

        JsonNode orderData = extractData(orderRes);
        String order1Id = orderData.path("id").asText();
        String txn1Id = orderData.path("merchantTxnId").asText();

        // Idempotency replay returns same order without re-calling Easebuzz
        mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res1InvoiceId,
                                "paymentMethod", "UPI",
                                "idempotencyKey", "idem-gw-ananya-1"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.id", is(order1Id)));
        verify(easebuzzHttpClient, times(1)).postForm(contains("/payment/initiateLink"), anyMap());

        // Cross-resident reuse of idempotency key is rejected (409)
        mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res2InvoiceId,
                                "paymentMethod", "UPI",
                                "idempotencyKey", "idem-gw-ananya-1"
                        ))))
                .andExpect(status().isConflict());

        // 4. Client return NEVER marks payment SUCCESS; transitions to PROCESSING when Easebuzz has not settled yet
        when(easebuzzHttpClient.postForm(contains("/transaction/v2.1/retrieve"), anyMap()))
                .thenReturn("{\"status\":true,\"msg\":[{\"txnid\":\"" + txn1Id + "\",\"status\":\"pending\"}]}");

        mockMvc.perform(post("/payments/gateway/orders/" + order1Id + "/return")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"outcomeHint\":\"RETURNED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("PROCESSING")));

        // Invoice must still be ISSUED (paidAmount = 0)
        mockMvc.perform(get("/invoices/" + res1InvoiceId)
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("ISSUED")))
                .andExpect(jsonPath("$.data.paidAmount", is(0)));

        // 5. Webhook with INVALID signature must fail 401 and leave invoice unpaid
        mockMvc.perform(post("/payments/gateway/webhooks/easebuzz")
                        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                        .param("key", TEST_KEY)
                        .param("txnid", txn1Id)
                        .param("amount", "11500.00")
                        .param("productinfo", "StayLedger Rent")
                        .param("firstname", "Ananya Verma")
                        .param("email", "ananya@example.com")
                        .param("status", "success")
                        .param("easepayid", "EBZ_PAY_1001")
                        .param("hash", "invalid-signature-hex"))
                .andExpect(status().isUnauthorized());

        // 6. Webhook with VALID reverse SHA-512 signature confirms payment, updates invoice, ledger, dashboard, notifications & receipt
        Map<String, String> validWebhook = new LinkedHashMap<>();
        validWebhook.put("key", TEST_KEY);
        validWebhook.put("txnid", txn1Id);
        validWebhook.put("amount", "11500.00");
        validWebhook.put("productinfo", "StayLedger Rent");
        validWebhook.put("firstname", "Ananya Verma");
        validWebhook.put("email", "ananya@example.com");
        validWebhook.put("udf1", order1Id);
        validWebhook.put("udf2", res1InvoiceId);
        validWebhook.put("udf3", owner1.userId());
        validWebhook.put("status", "success");
        validWebhook.put("easepayid", "EBZ_PAY_1001");
        validWebhook.put("bank_ref_num", "UTR9988776655");
        validWebhook.put("mode", "UPI");
        validWebhook.put("hash", EasebuzzHashUtil.generateReverseHash(validWebhook, TEST_SALT));

        var webhookReq = post("/payments/gateway/webhooks/easebuzz")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED);
        for (Map.Entry<String, String> entry : validWebhook.entrySet()) {
            webhookReq.param(entry.getKey(), entry.getValue());
        }
        mockMvc.perform(webhookReq)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("PROCESSED")));

        // Duplicate webhook replay must return DUPLICATE and NOT double-credit invoice!
        var dupWebhookReq = post("/payments/gateway/webhooks/easebuzz")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED);
        for (Map.Entry<String, String> entry : validWebhook.entrySet()) {
            dupWebhookReq.param(entry.getKey(), entry.getValue());
        }
        mockMvc.perform(dupWebhookReq)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("DUPLICATE")));

        // Verify order is SUCCESS, invoice is PAID, receipt works, and settlementStatus is PENDING (tracked separately!)
        mockMvc.perform(get("/payments/gateway/orders/" + order1Id + "?sync=false")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("SUCCESS")))
                .andExpect(jsonPath("$.data.settlementStatus", is("PENDING")))
                .andExpect(jsonPath("$.data.providerPaymentId", is("EBZ_PAY_1001")))
                .andExpect(jsonPath("$.data.bankRefNum", is("UTR9988776655")))
                .andExpect(jsonPath("$.data.receiptNumber", notNullValue()));

        mockMvc.perform(get("/invoices/" + res1InvoiceId)
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("PAID")))
                .andExpect(jsonPath("$.data.paidAmount", is(11500)));

        mockMvc.perform(get("/payments/gateway/orders/" + order1Id + "/receipt")
                        .header("Authorization", "Bearer " + res1Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.amount", is(11500)))
                .andExpect(jsonPath("$.data.referenceNumber", is("UTR9988776655")));

        // Verify Owner 1 dashboard & ledger reflect payment; Owner 2 is strictly isolated
        mockMvc.perform(get("/owners/dashboard")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.collectedThisMonth", is(11500)));

        mockMvc.perform(get("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(0)));

        mockMvc.perform(get("/payments/gateway/orders/" + order1Id)
                        .header("Authorization", "Bearer " + owner2.accessToken()))
                .andExpect(status().isNotFound());

        // 7. Reconcile updates settlement status separately via Easebuzz payout API
        when(easebuzzHttpClient.postForm(contains("/payout/v1/retrieve"), anyMap()))
                .thenReturn("{\"status\":true,\"data\":[{\"txnid\":\"" + txn1Id + "\",\"easepayid\":\"EBZ_PAY_1001\",\"bank_transaction_id\":\"SETTLE_UTR_77\",\"status\":\"settled\"}]}");

        mockMvc.perform(post("/payments/gateway/reconcile")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].settlementStatus", is("SETTLED")))
                .andExpect(jsonPath("$.data[0].settlementReference", is("SETTLE_UTR_77")));

        // 8. Resident CANNOT initiate refund (403); Owner 1 initiates refund -> reverts invoice & marks REFUNDED
        mockMvc.perform(post("/payments/gateway/orders/" + order1Id + "/refund")
                        .header("Authorization", "Bearer " + res1Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Unauthorized test\"}"))
                .andExpect(status().isForbidden());

        when(easebuzzHttpClient.postForm(contains("/refund/v2/initiate"), anyMap()))
                .thenReturn("{\"status\":true,\"refund_id\":\"EBZ_REF_501\",\"refund_status\":\"refunded\"}");

        mockMvc.perform(post("/payments/gateway/orders/" + order1Id + "/refund")
                        .header("Authorization", "Bearer " + owner1.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":11500.00,\"reason\":\"Security adjustment refund\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status", is("SUCCESS")))
                .andExpect(jsonPath("$.data.providerRefundId", is("EBZ_REF_501")));

        mockMvc.perform(get("/payments/gateway/orders/" + order1Id + "?sync=false")
                        .header("Authorization", "Bearer " + owner1.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("REFUNDED")));

        // 9. Failed / Cancelled flow on Resident 2's invoice leaves invoice unpaid
        MvcResult ord2Res = mockMvc.perform(post("/payments/gateway/orders")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "invoiceId", res2InvoiceId,
                                "paymentMethod", "DEBIT_CARD",
                                "idempotencyKey", "idem-gw-rohan-fail"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();

        String order2Id = extractData(ord2Res).path("id").asText();
        String txn2Id = extractData(ord2Res).path("merchantTxnId").asText();

        when(easebuzzHttpClient.postForm(contains("/transaction/v2.1/retrieve"), anyMap()))
                .thenReturn("{\"status\":true,\"msg\":[{\"txnid\":\"" + txn2Id + "\",\"status\":\"userCancelled\",\"error_Message\":\"Cancelled by user\"}]}");

        mockMvc.perform(post("/payments/gateway/orders/" + order2Id + "/return")
                        .header("Authorization", "Bearer " + res2Session.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"outcomeHint\":\"CANCELLED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("CANCELLED")));

        mockMvc.perform(get("/invoices/" + res2InvoiceId)
                        .header("Authorization", "Bearer " + res2Session.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status", is("ISSUED")));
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
                                "lateFeeAmount", 250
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
                                "baseMonthlyRent", rent,
                                "hasAttachedBathroom", true,
                                "hasBalcony", false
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
