package com.pgmanagement.saas.modules.auth.otp;

import java.util.Optional;

/**
 * Storage SPI for managing OTP challenge lifecycles, cooldowns, and request counters.
 */
public interface OtpStorage {

    boolean isCooldownActive(String e164Phone);

    long getCooldownRemainingSeconds(String e164Phone);

    void setCooldown(String e164Phone, int cooldownSeconds);

    void clearCooldown(String e164Phone);

    boolean isHourlyLimitExceeded(String e164Phone, int limitPerHour);

    void incrementHourlyCount(String e164Phone);

    void decrementHourlyCount(String e164Phone);

    void saveChallenge(OtpChallenge challenge, int ttlSeconds);

    Optional<OtpChallenge> getChallenge(String e164Phone);

    Optional<String> getChallengeId(String e164Phone);

    OtpVerificationResult verifyAndConsumeChallenge(
            String e164Phone,
            String candidateHash,
            String expectedChallengeId,
            int maxAttempts);

    void updateChallengeAttempts(String e164Phone, OtpChallenge challenge, int remainingTtlSeconds);

    void deleteChallenge(String e164Phone);
}
