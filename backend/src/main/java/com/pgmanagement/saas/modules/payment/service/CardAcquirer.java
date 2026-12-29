package com.pgmanagement.saas.modules.payment.service;

import java.net.URI;
import java.util.UUID;

/** Implement only with an approved hosted checkout and authenticated settlement verification. */
public interface CardAcquirer {
    URI hostedCheckout(UUID invoiceId, long outstandingPaise, UUID idempotencyKey);
    boolean verifySettlement(UUID invoiceId, long outstandingPaise, String providerReference);
}
