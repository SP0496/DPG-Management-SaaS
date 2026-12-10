package com.pgmanagement.saas.modules.payment.entity;

import java.util.Set;

public enum GatewayPaymentStatus {
    CREATED,
    PENDING,
    PROCESSING,
    SUCCESS,
    FAILED,
    CANCELLED,
    REFUNDED,
    PARTIALLY_REFUNDED;

    // Historical local cancellation (and amount-mismatch failures) did not close the provider session.
    public static final Set<GatewayPaymentStatus> POSSIBLY_PAYABLE =
            Set.of(CREATED, PENDING, PROCESSING, CANCELLED, FAILED);
}
