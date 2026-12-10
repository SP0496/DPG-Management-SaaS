package com.pgmanagement.saas.modules.payment.dto.response;

import com.pgmanagement.saas.modules.payment.entity.RefundStatus;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Data
@Builder
public class PaymentRefundResponse {

    private UUID id;
    private UUID paymentOrderId;
    private UUID paymentId;
    private UUID ownerId;
    private UUID residentId;
    private UUID invoiceId;
    private String merchantRefundId;
    private String providerRefundId;
    private long amountPaise;
    private BigDecimal amount;
    private String currency;
    private String reason;
    private RefundStatus status;
    private Instant refundedAt;
    private Instant createdAt;
}
