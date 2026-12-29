package com.pgmanagement.saas.modules.auth.otp;

import com.pgmanagement.saas.modules.auth.sms.SmsProperties;
import com.pgmanagement.saas.modules.auth.sms.SmsProvider;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import com.pgmanagement.saas.shared.util.PhoneNumberUtils;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Core OTP orchestration service handling cryptographically secure OTP generation,
 * dedicated HMAC-SHA-256 hashing, atomic Redis-backed challenge lifecycles, single-use
 * verification, resend cooldowns, attempt limits, and SMS dispatch with failure rollback.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class OtpService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final String HMAC_ALGORITHM = "HmacSHA256";

    private final OtpStorage otpStorage;
    private final SmsProvider smsProvider;
    private final SmsProperties smsProperties;

    @PostConstruct
    void validateConfiguration() {
        requireHmacSecretBytes();
    }

    public OtpRequestResult requestOtp(String rawPhone) {
        if ("disabled".equals(smsProvider.getProviderName())) {
            throw new ServiceUnavailableException("SMS authentication is not configured");
        }
        String normalizedPhone = PhoneNumberUtils.normalizeIndianE164(rawPhone);

        if (otpStorage.isHourlyLimitExceeded(normalizedPhone, smsProperties.getHourlyPhoneLimit())) {
            log.warn("Hourly OTP request limit exceeded for {}", maskPhone(normalizedPhone));
            throw new BadRequestException("Hourly OTP request limit exceeded for this mobile number. Please wait before retrying.");
        }

        if (otpStorage.isCooldownActive(normalizedPhone)) {
            long remainingSeconds = otpStorage.getCooldownRemainingSeconds(normalizedPhone);
            long waitTime = remainingSeconds > 0 ? remainingSeconds : smsProperties.getResendCooldownSeconds();
            throw new BadRequestException("Please wait " + waitTime + " seconds before requesting another verification code.");
        }

        String rawOtp = generateSecureNumericOtp(smsProperties.getOtpLength());
        String challengeId = UUID.randomUUID().toString();
        String otpHash = hmacHashOtp(challengeId, rawOtp);

        Instant now = Instant.now();
        Instant expiresAt = now.plusSeconds(smsProperties.getOtpExpirationSeconds());

        OtpChallenge challenge = new OtpChallenge(
                challengeId,
                normalizedPhone,
                otpHash,
                0,
                now,
                expiresAt
        );

        otpStorage.saveChallenge(challenge, smsProperties.getOtpExpirationSeconds());
        otpStorage.setCooldown(normalizedPhone, smsProperties.getResendCooldownSeconds());
        otpStorage.incrementHourlyCount(normalizedPhone);

        try {
            smsProvider.sendOtp(normalizedPhone, rawOtp);
        } catch (RuntimeException ex) {
            rollbackOtpReservation(normalizedPhone, challengeId);
            throw ex;
        }

        log.info("OTP challenge {} issued for mobile number {}", challengeId, maskPhone(normalizedPhone));

        return new OtpRequestResult(
                challengeId,
                normalizedPhone,
                smsProperties.getOtpExpirationSeconds(),
                smsProperties.getResendCooldownSeconds()
        );
    }

    public void verifyOtp(String rawPhone, String rawOtp, String optionalChallengeId) {
        if ("disabled".equals(smsProvider.getProviderName())) {
            throw new ServiceUnavailableException("SMS authentication is not configured");
        }
        String normalizedPhone = PhoneNumberUtils.normalizeIndianE164(rawPhone);

        if (rawOtp == null || !rawOtp.trim().matches("^\\d{" + smsProperties.getOtpLength() + "}$")) {
            throw new BadRequestException("Verification code must be a " + smsProperties.getOtpLength() + "-digit numeric code.");
        }

        String activeChallengeId = (optionalChallengeId != null && !optionalChallengeId.isBlank())
                ? optionalChallengeId.trim()
                : otpStorage.getChallengeId(normalizedPhone)
                        .orElseThrow(() -> new BadRequestException(
                                "Verification code has expired or was not requested. Please request a new OTP."));

        String candidateHash = hmacHashOtp(activeChallengeId, rawOtp.trim());

        OtpVerificationResult result = otpStorage.verifyAndConsumeChallenge(
                normalizedPhone,
                candidateHash,
                optionalChallengeId,
                smsProperties.getMaxVerifyAttempts()
        );

        switch (result.status()) {
            case OK -> log.info("OTP challenge {} successfully verified for {}", activeChallengeId, maskPhone(normalizedPhone));
            case NOT_FOUND -> throw new BadRequestException(
                    "Verification code has expired or was not requested. Please request a new OTP.");
            case SESSION_MISMATCH -> throw new BadRequestException(
                    "Invalid OTP session. Please request a fresh OTP.");
            case MAX_ATTEMPTS -> {
                log.warn("Challenge {} for {} reached maximum attempts. Purged.", activeChallengeId, maskPhone(normalizedPhone));
                throw new BadRequestException("Maximum verification attempts exceeded. Please request a new OTP.");
            }
            case LOCKED -> {
                log.warn("Challenge {} for {} locked after {} failed attempts.",
                        activeChallengeId, maskPhone(normalizedPhone), smsProperties.getMaxVerifyAttempts());
                throw new BadRequestException("Invalid verification code. Maximum attempts exceeded. Please request a new OTP.");
            }
            case INVALID -> {
                log.warn("Invalid OTP attempt for challenge {} on {} ({} attempt(s) remaining)",
                        activeChallengeId, maskPhone(normalizedPhone), result.remainingAttempts());
                throw new BadRequestException("Invalid verification code. " + result.remainingAttempts() + " attempt(s) remaining.");
            }
        }
    }

    private void rollbackOtpReservation(String normalizedPhone, String challengeId) {
        try {
            otpStorage.deleteChallenge(normalizedPhone);
            otpStorage.clearCooldown(normalizedPhone);
            otpStorage.decrementHourlyCount(normalizedPhone);
            log.warn("Rolled back OTP challenge {} and throttle reservation after SMS dispatch failure for {}",
                    challengeId, maskPhone(normalizedPhone));
        } catch (RuntimeException cleanupEx) {
            log.error("Failed to roll back OTP reservation for challenge {}: {}",
                    challengeId, cleanupEx.getClass().getSimpleName());
        }
    }

    private String generateSecureNumericOtp(int length) {
        int max = (int) Math.pow(10, length);
        int val = SECURE_RANDOM.nextInt(max);
        return String.format("%0" + length + "d", val);
    }

    String hmacHashOtp(String challengeId, String rawOtp) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(new SecretKeySpec(requireHmacSecretBytes(), HMAC_ALGORITHM));
            byte[] digest = mac.doFinal((challengeId + ":" + rawOtp).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException | InvalidKeyException ex) {
            throw new IllegalStateException("HMAC-SHA-256 OTP hashing unavailable", ex);
        }
    }

    private byte[] requireHmacSecretBytes() {
        String secret = smsProperties.getOtpHmacSecret();
        if (!StringUtils.hasText(secret) || secret.trim().getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("OTP_HMAC_SECRET must be configured and at least 32 bytes");
        }
        return secret.trim().getBytes(StandardCharsets.UTF_8);
    }

    private String maskPhone(String phone) {
        if (phone == null || phone.length() < 7) {
            return "******";
        }
        return phone.substring(0, 3) + "******" + phone.substring(phone.length() - 4);
    }
}
