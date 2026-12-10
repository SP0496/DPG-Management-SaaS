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
@Table(name = "payment_refunds")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PaymentRefund extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "payment_order_id", nullable = false)
    private UUID paymentOrderId;

    @Column(name = "payment_id")
    private UUID paymentId;

    @Column(name = "owner_id", nullable = false)
    private UUID ownerId;

    @Column(name = "resident_id", nullable = false)
    private UUID residentId;

    @Column(name = "invoice_id", nullable = false)
    private UUID invoiceId;

    @Column(name = "merchant_refund_id", nullable = false, unique = true, length = 80)
    private String merchantRefundId;

    @Column(name = "provider_refund_id", length = 120)
    private String providerRefundId;

    @Column(name = "amount_paise", nullable = false)
    private long amountPaise;

    @Builder.Default
    @Column(nullable = false, length = 10)
    private String currency = "INR";

    @Column(columnDefinition = "TEXT")
    private String reason;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private RefundStatus status = RefundStatus.INITIATED;

    @Column(name = "initiated_by_user_id", nullable = false)
    private UUID initiatedByUserId;

    @Column(name = "provider_response", columnDefinition = "TEXT")
    private String providerResponse;

    @Column(name = "refunded_at")
    private Instant refundedAt;

    @Column(name = "ledger_applied", nullable = false)
    private boolean ledgerApplied;
}
