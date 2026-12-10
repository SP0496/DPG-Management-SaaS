package com.pgmanagement.saas.modules.payment.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentMethod;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.GatewaySettlementStatus;
import com.pgmanagement.saas.modules.payment.entity.RefundStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class EasebuzzGatewayAdapterTest {

    private PaymentGatewayProperties properties;
    private EasebuzzHttpClient httpClient;
    private EasebuzzGatewayAdapter adapter;

    @BeforeEach
    void setUp() {
        properties = new PaymentGatewayProperties();
        properties.getEasebuzz().setEnv("test");
        properties.getEasebuzz().setKey("EBZ_TEST_KEY");
        properties.getEasebuzz().setSalt("EBZ_TEST_SALT");
        properties.getEasebuzz().setSlicesEnabled(true);
        properties.getEasebuzz().setSubMerchantEnabled(true);
        properties.getEasebuzz().setSeamlessUpiEnabled(true);

        httpClient = mock(EasebuzzHttpClient.class);
        adapter = new EasebuzzGatewayAdapter(properties, httpClient, new ObjectMapper());
    }

    @Test
    void initiatesPaymentWithOfficialSha512HashSlicesSplitAndSeamlessUpiFallback() {
        when(httpClient.postForm(eq("https://testpay.easebuzz.in/payment/initiateLink"), anyMap()))
                .thenReturn("{\"status\":1,\"data\":\"ACCESS_KEY_123\"}");
        when(httpClient.postForm(eq("https://testpay.easebuzz.in/initiate_seamless_payment/"), anyMap()))
                .thenReturn("{\"status\":true,\"qr_link\":\"upi://pay?pa=pg@icici&am=12500.00&cu=INR\"}");

        PaymentGatewayProvider.GatewayInitiationCommand cmd = new PaymentGatewayProvider.GatewayInitiationCommand(
                "SLTXN1001",
                new BigDecimal("12500.00"),
                "StayLedger Rent INV-101",
                "Aarav Sharma",
                "aarav@example.com",
                "9876543210",
                "https://api.example.com/surl",
                "https://api.example.com/furl",
                GatewayPaymentMethod.UPI,
                "SUB_MERCH_01",
                "{\"owner_slice_01\":12500.00}",
                "order-uuid-1",
                "inv-uuid-1",
                "owner-uuid-1",
                "res-uuid-1",
                "INV-101"
        );

        PaymentGatewayProvider.GatewayInitiationResult result = adapter.initiatePayment(cmd);
        assertThat(result.accessKey()).isEqualTo("ACCESS_KEY_123");
        assertThat(result.checkoutUrl()).isEqualTo("https://testpay.easebuzz.in/pay/ACCESS_KEY_123");
        assertThat(result.upiIntentUrl()).isEqualTo("upi://pay?pa=pg@icici&am=12500.00&cu=INR");

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, String>> captor = ArgumentCaptor.forClass(Map.class);
        verify(httpClient).postForm(eq("https://testpay.easebuzz.in/payment/initiateLink"), captor.capture());

        Map<String, String> sent = captor.getValue();
        String expectedHash = EasebuzzHashUtil.generateInitiateHash(
                "EBZ_TEST_KEY",
                "SLTXN1001",
                "12500.00",
                "StayLedger Rent INV-101",
                "Aarav Sharma",
                "aarav@example.com",
                "order-uuid-1",
                "inv-uuid-1",
                "owner-uuid-1",
                "res-uuid-1",
                "INV-101",
                "", "", "", "", "",
                "EBZ_TEST_SALT"
        );
        assertThat(sent.get("hash")).isEqualTo(expectedHash);
        assertThat(sent.get("show_payment_mode")).isEqualTo("UPI");
        assertThat(sent.get("sub_merchant_id")).isEqualTo("SUB_MERCH_01");
        assertThat(sent.get("split_payments")).isEqualTo("{\"owner_slice_01\":12500.00}");
    }

    @Test
    void verifiesReverseWebhookSha512SignatureAndRejectsTamperedPayload() {
        Map<String, String> params = new LinkedHashMap<>();
        params.put("key", "EBZ_TEST_KEY");
        params.put("txnid", "SLTXN2001");
        params.put("amount", "8500.00");
        params.put("productinfo", "StayLedger Rent INV-201");
        params.put("firstname", "Riya");
        params.put("email", "riya@example.com");
        params.put("udf1", "order-2");
        params.put("udf2", "inv-2");
        params.put("udf3", "owner-2");
        params.put("status", "success");
        params.put("easepayid", "EBZ99887766");
        params.put("bank_ref_num", "431209876543");
        params.put("mode", "UPI");
        params.put("hash", EasebuzzHashUtil.generateReverseHash(params, "EBZ_TEST_SALT"));

        PaymentGatewayProvider.GatewayWebhookPayload parsed = adapter.parseAndVerifyWebhook(params, "{}");
        assertThat(parsed.signatureValid()).isTrue();
        assertThat(parsed.mappedStatus()).isEqualTo(GatewayPaymentStatus.SUCCESS);
        assertThat(parsed.providerPaymentId()).isEqualTo("EBZ99887766");
        assertThat(parsed.bankRefNum()).isEqualTo("431209876543");
        assertThat(parsed.settlementStatus()).isEqualTo(GatewaySettlementStatus.PENDING);

        // Tamper amount -> signature verification must fail!
        params.put("amount", "1.00");
        PaymentGatewayProvider.GatewayWebhookPayload tampered = adapter.parseAndVerifyWebhook(params, "{}");
        assertThat(tampered.signatureValid()).isFalse();
    }

    @Test
    void retrievesTransactionAndInitiatesRefundV2WithOfficialHashes() {
        when(httpClient.postForm(eq("https://testdashboard.easebuzz.in/transaction/v2.1/retrieve"), anyMap()))
                .thenReturn("{\"status\":true,\"msg\":[{\"txnid\":\"SLTXN3001\",\"easepayid\":\"EBZ112233\",\"status\":\"success\",\"amount\":\"10000.00\",\"mode\":\"DC\",\"bank_ref_num\":\"RRN9988\"}]}");

        PaymentGatewayProvider.GatewayTransactionResult txn = adapter.retrieveTransaction("SLTXN3001");
        assertThat(txn.found()).isTrue();
        assertThat(txn.mappedStatus()).isEqualTo(GatewayPaymentStatus.SUCCESS);
        assertThat(txn.providerPaymentId()).isEqualTo("EBZ112233");
        assertThat(txn.providerMode()).isEqualTo("DC");

        when(httpClient.postForm(eq("https://testdashboard.easebuzz.in/refund/v2/initiate"), anyMap()))
                .thenReturn("{\"status\":true,\"refund_id\":\"EBZ_RF_01\",\"refund_status\":\"queued\"}");

        PaymentGatewayProvider.GatewayRefundResult refund = adapter.initiateRefund(
                new PaymentGatewayProvider.GatewayRefundCommand(
                        "RF1001",
                        "SLTXN3001",
                        "EBZ112233",
                        new BigDecimal("10000.00"),
                        new BigDecimal("10000.00"),
                        "test@example.com",
                        "9876543210",
                        "Duplicate charge"
                )
        );
        assertThat(refund.accepted()).isTrue();
        assertThat(refund.providerRefundId()).isEqualTo("EBZ_RF_01");
        assertThat(refund.status()).isEqualTo(RefundStatus.PROCESSING);
    }
}
