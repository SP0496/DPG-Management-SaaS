package com.pgmanagement.saas.modules.auth.otp;

/**
 * Outcome of an atomic OTP verification and single-use consumption attempt.
 */
public record OtpVerificationResult(Status status, int remainingAttempts) {

    public enum Status {
        OK,
        NOT_FOUND,
        SESSION_MISMATCH,
        MAX_ATTEMPTS,
        LOCKED,
        INVALID
    }
}
