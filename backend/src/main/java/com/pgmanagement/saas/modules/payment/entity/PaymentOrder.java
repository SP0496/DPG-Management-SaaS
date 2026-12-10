package com.pgmanagement.saas.modules.payment.entity;

import com.pgmanagement.saas.shared.entity.BaseAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "payment_orders")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PaymentOrder extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "owner_id", nullable = false)
    private UUID ownerId;

    @Column(name = "property_id", nullable = false)
    private UUID propertyId;

    @Column(name = "booking_id", nullable = false)
    private UUID bookingId;

    @Column(name = "resident_id", nullable = false)
    private UUID residentId;

    @Column(name = "invoice_id", nullable = false)
    private UUID invoiceId;

    @Column(name = "payment_id")
    private UUID paymentId;

    @Column(name = "idempotency_key", nullable = false, unique = true, length = 120)
    private String idempotencyKey;

    @Column(name = "merchant_txn_id", nullable = false, unique = true, length = 80)
    private String merchantTxnId;

    @Column(nullable = false, length = 30)
    private String provider;

    @Column(name = "provider_access_key", length = 255)
    private String providerAccessKey;

    @Column(name = "provider_payment_id", length = 120)
    private String providerPaymentId;

    @Column(name = "bank_ref_num", length = 120)
    private String bankRefNum;

    @Enumerated(EnumType.STRING)
    @Column(name = "selected_method", nullable = false, length = 30)
    private GatewayPaymentMethod selectedMethod;

    @Column(name = "provider_mode", length = 30)
    private String providerMode;

    @Column(name = "upi_app", length = 40)
    private String upiApp;

    @Column(name = "amount_paise", nullable = false)
    private long amountPaise;

    @Builder.Default
    @Column(nullable = false, length = 10)
    private String currency = "INR";

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private GatewayPaymentStatus status = GatewayPaymentStatus.CREATED;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(name = "settlement_status", nullable = false, length = 30)
    private GatewaySettlementStatus settlementStatus = GatewaySettlementStatus.PENDING;

    @Column(name = "settlement_reference", length = 120)
    private String settlementReference;

    @Column(name = "settled_at")
    private Instant settledAt;

    @Column(name = "split_label", length = 120)
    private String splitLabel;

    @Column(name = "sub_merchant_id", length = 120)
    private String subMerchantId;

    @Column(name = "split_payload", columnDefinition = "TEXT")
    private String splitPayload;

    @Builder.Default
    @Column(name = "refunded_amount_paise", nullable = false)
    private long refundedAmountPaise = 0L;

    @Column(name = "failure_reason", columnDefinition = "TEXT")
    private String failureReason;

    @Column(name = "receipt_number", unique = true, length = 60)
    private String receiptNumber;

    @Column(name = "checkout_url", columnDefinition = "TEXT")
    private String checkoutUrl;

    @Column(name = "upi_intent_url", columnDefinition = "TEXT")
    private String upiIntentUrl;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "expires_at")
    private Instant expiresAt;

    @Column(name = "provider_closed", nullable = false)
    private boolean providerClosed;
}
