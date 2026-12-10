package com.pgmanagement.saas.modules.payment.dto.response;

import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentMethod;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.GatewaySettlementStatus;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Data
@Builder
public class PaymentOrderResponse {

    private UUID id;
    private UUID ownerId;
    private UUID propertyId;
    private UUID bookingId;
    private UUID residentId;
    private UUID invoiceId;
    private UUID paymentId;

    private String propertyName;
    private String roomNumber;
    private String bedCode;
    private String residentName;
    private String residentPhone;
    private String invoiceNumber;
    private LocalDate billingMonth;

    private String idempotencyKey;
    private String merchantTxnId;
    private String provider;
    private String providerPaymentId;
    private String bankRefNum;

    private GatewayPaymentMethod selectedMethod;
    private String providerMode;
    private String upiApp;

    private long amountPaise;
    private BigDecimal amount;
    private String currency;
    private long refundedAmountPaise;
    private BigDecimal refundedAmount;

    private GatewayPaymentStatus status;
    private GatewaySettlementStatus settlementStatus;
    private String settlementReference;
    private Instant settledAt;

    private String splitLabel;
    private String subMerchantId;
    private String receiptNumber;
    private String failureReason;

    private String checkoutUrl;
    private String upiIntentUrl;
    private String callbackSchemePrefix;

    private Instant paidAt;
    private Instant expiresAt;
    private Instant createdAt;
    private Instant updatedAt;
}
