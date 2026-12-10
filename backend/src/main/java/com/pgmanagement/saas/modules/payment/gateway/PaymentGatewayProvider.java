package com.pgmanagement.saas.modules.payment.gateway;

import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentMethod;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.GatewaySettlementStatus;
import com.pgmanagement.saas.modules.payment.entity.RefundStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public interface PaymentGatewayProvider {

    String providerCode();

    List<GatewayPaymentMethod> supportedMethods();

    boolean isConfigured();

    boolean isSlicesMarketplaceEnabled();

    GatewayInitiationResult initiatePayment(GatewayInitiationCommand command);

    GatewayTransactionResult retrieveTransaction(String merchantTxnId);

    GatewayWebhookPayload parseAndVerifyWebhook(Map<String, String> params, String rawBody);

    GatewayRefundResult initiateRefund(GatewayRefundCommand command);

    GatewaySettlementResult fetchSettlements(LocalDate startDate, LocalDate endDate);

    record GatewayInitiationCommand(
            String merchantTxnId,
            BigDecimal amountRupees,
            String productInfo,
            String customerName,
            String customerEmail,
            String customerPhone,
            String successUrl,
            String failureUrl,
            GatewayPaymentMethod selectedMethod,
            String subMerchantId,
            String splitPaymentsJson,
            String udf1,
            String udf2,
            String udf3,
            String udf4,
            String udf5
    ) {
    }

    record GatewayInitiationResult(
            String provider,
            String accessKey,
            String checkoutUrl,
            String upiIntentUrl,
            String rawStatus,
            String message
    ) {
    }

    record GatewayTransactionResult(
            boolean found,
            String merchantTxnId,
            String providerPaymentId,
            String bankRefNum,
            BigDecimal amountRupees,
            String providerMode,
            GatewayPaymentStatus mappedStatus,
            String rawStatus,
            String errorMessage,
            Instant paidAt,
            GatewaySettlementStatus settlementStatus,
            String settlementReference
    ) {
    }

    record GatewayWebhookPayload(
            boolean signatureValid,
            String merchantKey,
            String merchantTxnId,
            String providerPaymentId,
            String bankRefNum,
            BigDecimal amountRupees,
            String providerMode,
            GatewayPaymentStatus mappedStatus,
            String rawStatus,
            String errorMessage,
            String settlementReference,
            GatewaySettlementStatus settlementStatus,
            String udf1,
            String udf2,
            String udf3
    ) {
    }

    GatewayRefundVerification retrieveRefund(String providerPaymentId, String merchantRefundId);

    record GatewayRefundVerification(String providerRefundId, RefundStatus status, BigDecimal amountRupees,
                                     String rawResponse) {
    }

    record GatewayRefundCommand(
            String merchantRefundId,
            String merchantTxnId,
            String providerPaymentId,
            BigDecimal refundAmountRupees,
            BigDecimal originalAmountRupees,
            String customerEmail,
            String customerPhone,
            String reason
    ) {
    }

    record GatewayRefundResult(
            boolean accepted,
            String providerRefundId,
            RefundStatus status,
            String message,
            String rawResponse
    ) {
    }

    record GatewaySettlementItem(
            String merchantTxnId,
            String providerPaymentId,
            String settlementReference,
            GatewaySettlementStatus status,
            Instant settledAt
    ) {
    }

    record GatewaySettlementResult(
            boolean supported,
            String message,
            List<GatewaySettlementItem> items
    ) {
    }
}
