package com.pgmanagement.saas.modules.auth.otp;

import java.io.Serializable;
import java.time.Instant;

/**
 * Metadata record for an active OTP challenge stored in Redis.
 * The raw OTP is NEVER stored; only its cryptographically salted hash is retained.
 */
public record OtpChallenge(
        String challengeId,
        String e164Phone,
        String otpHash,
        int attempts,
        Instant createdAt,
        Instant expiresAt
) implements Serializable {}
