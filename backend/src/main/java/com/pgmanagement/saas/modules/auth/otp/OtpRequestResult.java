package com.pgmanagement.saas.modules.auth.otp;

public record OtpRequestResult(
        String challengeId,
        String e164Phone,
        int expiresInSeconds,
        int resendCooldownSeconds
) {}
