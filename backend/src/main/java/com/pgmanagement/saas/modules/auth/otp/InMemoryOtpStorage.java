package com.pgmanagement.saas.modules.auth.otp;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

/**
 * In-memory fallback and test storage for OTP challenges and throttling.
 * Strictly intended for local development and automated tests.
 */
@Component("inMemoryOtpStorage")
@Slf4j
public class InMemoryOtpStorage implements OtpStorage {

    private record TimedChallenge(OtpChallenge challenge, Instant expiresAt) {}
    private record TimedCooldown(Instant expiresAt) {}
    private record HourlyCounter(int count, Instant windowExpiresAt) {}

    private final Map<String, TimedChallenge> challenges = new ConcurrentHashMap<>();
    private final Map<String, TimedCooldown> cooldowns = new ConcurrentHashMap<>();
    private final Map<String, HourlyCounter> hourlyCounters = new ConcurrentHashMap<>();

    @Override
    public synchronized Reservation reserveChallenge(OtpChallenge challenge, int ttlSeconds,
                                                     int cooldownSeconds, int hourlyLimit) {
        String phone = challenge.e164Phone();
        if (isHourlyLimitExceeded(phone, hourlyLimit)) {
            return Reservation.HOURLY_LIMIT;
        }
        if (isCooldownActive(phone)) {
            return Reservation.COOLDOWN;
        }
        saveChallenge(challenge, ttlSeconds);
        setCooldown(phone, cooldownSeconds);
        incrementHourlyCount(phone);
        return Reservation.OK;
    }

    @Override
    public synchronized void releaseChallenge(OtpChallenge challenge) {
        String phone = challenge.e164Phone();
        if (getChallengeId(phone).filter(challenge.challengeId()::equals).isPresent()) {
            deleteChallenge(phone);
            clearCooldown(phone);
        }
        decrementHourlyCount(phone);
    }

    @Override
    public boolean isCooldownActive(String e164Phone) {
        TimedCooldown cooldown = cooldowns.get(e164Phone);
        if (cooldown == null) {
            return false;
        }
        if (!Instant.now().isBefore(cooldown.expiresAt())) {
            cooldowns.remove(e164Phone);
            return false;
        }
        return true;
    }

    @Override
    public long getCooldownRemainingSeconds(String e164Phone) {
        TimedCooldown cooldown = cooldowns.get(e164Phone);
        if (cooldown == null) {
            return 0;
        }
        long remaining = cooldown.expiresAt().getEpochSecond() - Instant.now().getEpochSecond();
        return Math.max(0, remaining);
    }

    @Override
    public void setCooldown(String e164Phone, int cooldownSeconds) {
        cooldowns.put(e164Phone, new TimedCooldown(Instant.now().plusSeconds(cooldownSeconds)));
    }

    @Override
    public void clearCooldown(String e164Phone) {
        cooldowns.remove(e164Phone);
    }

    @Override
    public boolean isHourlyLimitExceeded(String e164Phone, int limitPerHour) {
        HourlyCounter counter = hourlyCounters.get(e164Phone);
        if (counter == null) {
            return false;
        }
        if (Instant.now().isAfter(counter.windowExpiresAt())) {
            hourlyCounters.remove(e164Phone);
            return false;
        }
        return counter.count() >= limitPerHour;
    }

    @Override
    public void incrementHourlyCount(String e164Phone) {
        hourlyCounters.compute(e164Phone, (k, current) -> {
            Instant now = Instant.now();
            if (current == null || now.isAfter(current.windowExpiresAt())) {
                return new HourlyCounter(1, now.plusSeconds(3600));
            }
            return new HourlyCounter(current.count() + 1, current.windowExpiresAt());
        });
    }

    @Override
    public void decrementHourlyCount(String e164Phone) {
        hourlyCounters.computeIfPresent(e164Phone, (k, current) -> {
            if (current.count() <= 1 || Instant.now().isAfter(current.windowExpiresAt())) {
                return null;
            }
            return new HourlyCounter(current.count() - 1, current.windowExpiresAt());
        });
    }

    @Override
    public void saveChallenge(OtpChallenge challenge, int ttlSeconds) {
        challenges.put(challenge.e164Phone(), new TimedChallenge(challenge, Instant.now().plusSeconds(ttlSeconds)));
    }

    @Override
    public Optional<OtpChallenge> getChallenge(String e164Phone) {
        TimedChallenge timed = challenges.get(e164Phone);
        if (timed == null) {
            return Optional.empty();
        }
        if (Instant.now().isAfter(timed.expiresAt())) {
            challenges.remove(e164Phone);
            return Optional.empty();
        }
        return Optional.of(timed.challenge());
    }

    @Override
    public Optional<String> getChallengeId(String e164Phone) {
        return getChallenge(e164Phone).map(OtpChallenge::challengeId);
    }

    @Override
    public OtpVerificationResult verifyAndConsumeChallenge(
            String e164Phone,
            String candidateHash,
            String expectedChallengeId,
            int maxAttempts) {
        AtomicReference<OtpVerificationResult> outcome = new AtomicReference<>(
                new OtpVerificationResult(OtpVerificationResult.Status.NOT_FOUND, 0)
        );

        challenges.compute(e164Phone, (k, timed) -> {
            if (timed == null || Instant.now().isAfter(timed.expiresAt())) {
                outcome.set(new OtpVerificationResult(OtpVerificationResult.Status.NOT_FOUND, 0));
                return null;
            }
            OtpChallenge challenge = timed.challenge();
            if (expectedChallengeId != null && !expectedChallengeId.isBlank()
                    && !challenge.challengeId().equalsIgnoreCase(expectedChallengeId.trim())) {
                outcome.set(new OtpVerificationResult(OtpVerificationResult.Status.SESSION_MISMATCH, 0));
                return timed;
            }
            if (challenge.attempts() >= maxAttempts) {
                outcome.set(new OtpVerificationResult(OtpVerificationResult.Status.MAX_ATTEMPTS, 0));
                return null;
            }
            boolean match = MessageDigest.isEqual(
                    challenge.otpHash().getBytes(StandardCharsets.UTF_8),
                    candidateHash.getBytes(StandardCharsets.UTF_8)
            );
            if (match) {
                outcome.set(new OtpVerificationResult(OtpVerificationResult.Status.OK, 0));
                return null; // Atomic single-use invalidation
            }
            int newAttempts = challenge.attempts() + 1;
            if (newAttempts >= maxAttempts) {
                outcome.set(new OtpVerificationResult(OtpVerificationResult.Status.LOCKED, 0));
                return null;
            }
            int remaining = maxAttempts - newAttempts;
            outcome.set(new OtpVerificationResult(OtpVerificationResult.Status.INVALID, remaining));
            OtpChallenge updated = new OtpChallenge(
                    challenge.challengeId(),
                    challenge.e164Phone(),
                    challenge.otpHash(),
                    newAttempts,
                    challenge.createdAt(),
                    challenge.expiresAt()
            );
            return new TimedChallenge(updated, timed.expiresAt());
        });

        return outcome.get();
    }

    @Override
    public void updateChallengeAttempts(String e164Phone, OtpChallenge challenge, int remainingTtlSeconds) {
        challenges.put(e164Phone, new TimedChallenge(challenge, Instant.now().plusSeconds(Math.max(1, remainingTtlSeconds))));
    }

    @Override
    public void deleteChallenge(String e164Phone) {
        challenges.remove(e164Phone);
    }

    public void clear() {
        challenges.clear();
        cooldowns.clear();
        hourlyCounters.clear();
    }
}
