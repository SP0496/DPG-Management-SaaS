package com.pgmanagement.saas.modules.auth.otp;

import com.pgmanagement.saas.modules.auth.sms.SmsProperties;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Primary;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Production Redis implementation of OTP storage, atomic Lua verification/invalidation,
 * and request throttling.
 *
 * Never falls back to JVM-local memory in production (allowInMemoryFallback=false);
 * fails safely with 503 Service Unavailable if Redis is unreachable.
 */
@Component("redisOtpStorage")
@Primary
@Slf4j
public class RedisOtpStorage implements OtpStorage {

    private static final String KEY_CHALLENGE_PREFIX = "otp:challenge:";
    private static final String KEY_COOLDOWN_PREFIX = "otp:cooldown:";
    private static final String KEY_RATE_PREFIX = "otp:rate:phone:";

    private static final DefaultRedisScript<String> SAVE_CHALLENGE_SCRIPT = new DefaultRedisScript<>(
            """
            redis.call('HSET', KEYS[1],
              'challengeId', ARGV[1],
              'e164Phone', ARGV[2],
              'otpHash', ARGV[3],
              'attempts', '0',
              'createdAt', ARGV[4],
              'expiresAt', ARGV[5])
            redis.call('EXPIRE', KEYS[1], tonumber(ARGV[6]))
            return 'OK'
            """,
            String.class
    );

    private static final DefaultRedisScript<String> VERIFY_AND_CONSUME_SCRIPT = new DefaultRedisScript<>(
            """
            if redis.call('EXISTS', KEYS[1]) == 0 then
              return 'NOT_FOUND:0'
            end
            local cid = redis.call('HGET', KEYS[1], 'challengeId')
            if ARGV[2] ~= '' and string.lower(cid) ~= string.lower(ARGV[2]) then
              return 'SESSION_MISMATCH:0'
            end
            local attempts = tonumber(redis.call('HGET', KEYS[1], 'attempts') or '0')
            local maxAtt = tonumber(ARGV[3])
            if attempts >= maxAtt then
              redis.call('DEL', KEYS[1])
              return 'MAX_ATTEMPTS:0'
            end
            local expectedHash = redis.call('HGET', KEYS[1], 'otpHash')
            if expectedHash == ARGV[1] then
              redis.call('DEL', KEYS[1])
              return 'OK:0'
            end
            local newAttempts = redis.call('HINCRBY', KEYS[1], 'attempts', 1)
            if newAttempts >= maxAtt then
              redis.call('DEL', KEYS[1])
              return 'LOCKED:0'
            end
            return 'INVALID:' .. tostring(maxAtt - newAttempts)
            """,
            String.class
    );

    private static final DefaultRedisScript<Long> DECREMENT_HOURLY_SCRIPT = new DefaultRedisScript<>(
            """
            local current = tonumber(redis.call('GET', KEYS[1]) or '0')
            if current <= 1 then
              redis.call('DEL', KEYS[1])
              return 0
            end
            return redis.call('DECR', KEYS[1])
            """,
            Long.class
    );

    private static final DefaultRedisScript<String> RESERVE_SCRIPT = new DefaultRedisScript<>(
            """
            if tonumber(redis.call('GET', KEYS[3]) or '0') >= tonumber(ARGV[8]) then
              return 'HOURLY_LIMIT'
            end
            if redis.call('EXISTS', KEYS[2]) == 1 then
              return 'COOLDOWN'
            end
            redis.call('HSET', KEYS[1],
              'challengeId', ARGV[1],
              'e164Phone', ARGV[2],
              'otpHash', ARGV[3],
              'attempts', '0',
              'createdAt', ARGV[4],
              'expiresAt', ARGV[5])
            redis.call('EXPIRE', KEYS[1], tonumber(ARGV[6]))
            if tonumber(ARGV[7]) > 0 then
              redis.call('SET', KEYS[2], ARGV[1], 'EX', tonumber(ARGV[7]))
            end
            if redis.call('INCR', KEYS[3]) == 1 then
              redis.call('EXPIRE', KEYS[3], 3600)
            end
            return 'OK'
            """,
            String.class
    );

    private static final DefaultRedisScript<Long> RELEASE_SCRIPT = new DefaultRedisScript<>(
            """
            if redis.call('HGET', KEYS[1], 'challengeId') == ARGV[1] then
              redis.call('DEL', KEYS[1])
            end
            if redis.call('GET', KEYS[2]) == ARGV[1] then
              redis.call('DEL', KEYS[2])
            end
            if tonumber(redis.call('GET', KEYS[3]) or '0') > 0 then
              redis.call('DECR', KEYS[3])
            end
            return 1
            """,
            Long.class
    );

    private final ObjectProvider<StringRedisTemplate> redisTemplateProvider;
    private final SmsProperties smsProperties;
    private final InMemoryOtpStorage fallbackStorage;

    public RedisOtpStorage(
            ObjectProvider<StringRedisTemplate> redisTemplateProvider,
            SmsProperties smsProperties,
            InMemoryOtpStorage fallbackStorage) {
        this.redisTemplateProvider = redisTemplateProvider;
        this.smsProperties = smsProperties;
        this.fallbackStorage = fallbackStorage;
    }

    private StringRedisTemplate getRedisTemplateOrThrow() {
        StringRedisTemplate redis = null;
        try {
            redis = redisTemplateProvider.getIfAvailable();
        } catch (Exception ex) {
            handleRedisUnavailable("getRedisTemplate", ex);
            return null;
        }
        if (redis == null) {
            handleRedisUnavailable("getRedisTemplate", null);
        }
        return redis;
    }

    private void handleRedisUnavailable(String operation, Exception ex) {
        String classification = ex != null ? ex.getClass().getSimpleName() : "TEMPLATE_UNAVAILABLE";
        if (smsProperties.isAllowInMemoryFallback()) {
            log.warn("Redis unavailable during {}, using in-memory dev/test fallback: {}", operation, classification);
            return;
        }
        log.error("Redis OTP storage unavailable during {}: classification={}", operation, classification);
        throw new ServiceUnavailableException("Verification service is temporarily unavailable. Please try again.");
    }

    @Override
    public Reservation reserveChallenge(OtpChallenge challenge, int ttlSeconds,
                                        int cooldownSeconds, int hourlyLimit) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            return fallbackStorage.reserveChallenge(challenge, ttlSeconds, cooldownSeconds, hourlyLimit);
        }
        try {
            String result = redis.execute(RESERVE_SCRIPT, keysFor(challenge),
                    challenge.challengeId(),
                    challenge.e164Phone(),
                    challenge.otpHash(),
                    challenge.createdAt().toString(),
                    challenge.expiresAt().toString(),
                    String.valueOf(Math.max(1, ttlSeconds)),
                    String.valueOf(cooldownSeconds),
                    String.valueOf(hourlyLimit));
            return Reservation.valueOf(result);
        } catch (Exception ex) {
            handleRedisUnavailable("reserveChallenge", ex);
            return fallbackStorage.reserveChallenge(challenge, ttlSeconds, cooldownSeconds, hourlyLimit);
        }
    }

    @Override
    public void releaseChallenge(OtpChallenge challenge) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            fallbackStorage.releaseChallenge(challenge);
            return;
        }
        try {
            redis.execute(RELEASE_SCRIPT, keysFor(challenge), challenge.challengeId());
        } catch (Exception ex) {
            handleRedisUnavailable("releaseChallenge", ex);
            fallbackStorage.releaseChallenge(challenge);
        }
    }

    private List<String> keysFor(OtpChallenge challenge) {
        String phone = challenge.e164Phone();
        return List.of(KEY_CHALLENGE_PREFIX + phone, KEY_COOLDOWN_PREFIX + phone,
                KEY_RATE_PREFIX + phone + ":" + challenge.createdAt().truncatedTo(ChronoUnit.HOURS));
    }

    @Override
    public boolean isCooldownActive(String e164Phone) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            return fallbackStorage.isCooldownActive(e164Phone);
        }
        try {
            Boolean exists = redis.hasKey(KEY_COOLDOWN_PREFIX + e164Phone);
            return Boolean.TRUE.equals(exists);
        } catch (Exception ex) {
            handleRedisUnavailable("isCooldownActive", ex);
            return fallbackStorage.isCooldownActive(e164Phone);
        }
    }

    @Override
    public long getCooldownRemainingSeconds(String e164Phone) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            return fallbackStorage.getCooldownRemainingSeconds(e164Phone);
        }
        try {
            Long ttl = redis.getExpire(KEY_COOLDOWN_PREFIX + e164Phone);
            return (ttl != null && ttl > 0) ? ttl : 0;
        } catch (Exception ex) {
            handleRedisUnavailable("getCooldownRemainingSeconds", ex);
            return fallbackStorage.getCooldownRemainingSeconds(e164Phone);
        }
    }

    @Override
    public void setCooldown(String e164Phone, int cooldownSeconds) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            fallbackStorage.setCooldown(e164Phone, cooldownSeconds);
            return;
        }
        try {
            redis.opsForValue().set(KEY_COOLDOWN_PREFIX + e164Phone, "1", Duration.ofSeconds(cooldownSeconds));
        } catch (Exception ex) {
            handleRedisUnavailable("setCooldown", ex);
            fallbackStorage.setCooldown(e164Phone, cooldownSeconds);
        }
    }

    @Override
    public void clearCooldown(String e164Phone) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            fallbackStorage.clearCooldown(e164Phone);
            return;
        }
        try {
            redis.delete(KEY_COOLDOWN_PREFIX + e164Phone);
        } catch (Exception ex) {
            handleRedisUnavailable("clearCooldown", ex);
            fallbackStorage.clearCooldown(e164Phone);
        }
    }

    @Override
    public boolean isHourlyLimitExceeded(String e164Phone, int limitPerHour) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            return fallbackStorage.isHourlyLimitExceeded(e164Phone, limitPerHour);
        }
        try {
            String hourKey = KEY_RATE_PREFIX + e164Phone + ":" + currentHourSlot();
            String rawCount = redis.opsForValue().get(hourKey);
            if (rawCount == null) {
                return false;
            }
            return Integer.parseInt(rawCount) >= limitPerHour;
        } catch (Exception ex) {
            handleRedisUnavailable("isHourlyLimitExceeded", ex);
            return fallbackStorage.isHourlyLimitExceeded(e164Phone, limitPerHour);
        }
    }

    @Override
    public void incrementHourlyCount(String e164Phone) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            fallbackStorage.incrementHourlyCount(e164Phone);
            return;
        }
        try {
            String hourKey = KEY_RATE_PREFIX + e164Phone + ":" + currentHourSlot();
            Long count = redis.opsForValue().increment(hourKey);
            if (count != null && count == 1) {
                redis.expire(hourKey, Duration.ofHours(1));
            }
        } catch (Exception ex) {
            handleRedisUnavailable("incrementHourlyCount", ex);
            fallbackStorage.incrementHourlyCount(e164Phone);
        }
    }

    @Override
    public void decrementHourlyCount(String e164Phone) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            fallbackStorage.decrementHourlyCount(e164Phone);
            return;
        }
        try {
            String hourKey = KEY_RATE_PREFIX + e164Phone + ":" + currentHourSlot();
            redis.execute(DECREMENT_HOURLY_SCRIPT, List.of(hourKey));
        } catch (Exception ex) {
            handleRedisUnavailable("decrementHourlyCount", ex);
            fallbackStorage.decrementHourlyCount(e164Phone);
        }
    }

    @Override
    public void saveChallenge(OtpChallenge challenge, int ttlSeconds) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            fallbackStorage.saveChallenge(challenge, ttlSeconds);
            return;
        }
        try {
            redis.execute(
                    SAVE_CHALLENGE_SCRIPT,
                    List.of(KEY_CHALLENGE_PREFIX + challenge.e164Phone()),
                    challenge.challengeId(),
                    challenge.e164Phone(),
                    challenge.otpHash(),
                    challenge.createdAt().toString(),
                    challenge.expiresAt().toString(),
                    String.valueOf(Math.max(1, ttlSeconds))
            );
        } catch (Exception ex) {
            handleRedisUnavailable("saveChallenge", ex);
            fallbackStorage.saveChallenge(challenge, ttlSeconds);
        }
    }

    @Override
    public Optional<OtpChallenge> getChallenge(String e164Phone) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            return fallbackStorage.getChallenge(e164Phone);
        }
        try {
            Map<Object, Object> entries = redis.opsForHash().entries(KEY_CHALLENGE_PREFIX + e164Phone);
            if (entries == null || entries.isEmpty()) {
                return Optional.empty();
            }
            return Optional.of(new OtpChallenge(
                    String.valueOf(entries.get("challengeId")),
                    String.valueOf(entries.get("e164Phone")),
                    String.valueOf(entries.get("otpHash")),
                    Integer.parseInt(String.valueOf(entries.getOrDefault("attempts", "0"))),
                    Instant.parse(String.valueOf(entries.get("createdAt"))),
                    Instant.parse(String.valueOf(entries.get("expiresAt")))
            ));
        } catch (Exception ex) {
            handleRedisUnavailable("getChallenge", ex);
            return fallbackStorage.getChallenge(e164Phone);
        }
    }

    @Override
    public Optional<String> getChallengeId(String e164Phone) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            return fallbackStorage.getChallengeId(e164Phone);
        }
        try {
            Object rawCid = redis.opsForHash().get(KEY_CHALLENGE_PREFIX + e164Phone, "challengeId");
            if (rawCid == null) {
                return Optional.empty();
            }
            String cid = String.valueOf(rawCid);
            return cid.isBlank() ? Optional.empty() : Optional.of(cid);
        } catch (Exception ex) {
            handleRedisUnavailable("getChallengeId", ex);
            return fallbackStorage.getChallengeId(e164Phone);
        }
    }

    @Override
    public OtpVerificationResult verifyAndConsumeChallenge(
            String e164Phone,
            String candidateHash,
            String expectedChallengeId,
            int maxAttempts) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            return fallbackStorage.verifyAndConsumeChallenge(e164Phone, candidateHash, expectedChallengeId, maxAttempts);
        }
        try {
            String cidArg = expectedChallengeId != null ? expectedChallengeId.trim() : "";
            String rawResult = redis.execute(
                    VERIFY_AND_CONSUME_SCRIPT,
                    List.of(KEY_CHALLENGE_PREFIX + e164Phone),
                    candidateHash,
                    cidArg,
                    String.valueOf(maxAttempts)
            );
            return parseScriptResult(rawResult);
        } catch (Exception ex) {
            handleRedisUnavailable("verifyAndConsumeChallenge", ex);
            return fallbackStorage.verifyAndConsumeChallenge(e164Phone, candidateHash, expectedChallengeId, maxAttempts);
        }
    }

    @Override
    public void updateChallengeAttempts(String e164Phone, OtpChallenge challenge, int remainingTtlSeconds) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            fallbackStorage.updateChallengeAttempts(e164Phone, challenge, remainingTtlSeconds);
            return;
        }
        try {
            String key = KEY_CHALLENGE_PREFIX + e164Phone;
            redis.opsForHash().put(key, "attempts", String.valueOf(challenge.attempts()));
            redis.expire(key, Duration.ofSeconds(Math.max(1, remainingTtlSeconds)));
        } catch (Exception ex) {
            handleRedisUnavailable("updateChallengeAttempts", ex);
            fallbackStorage.updateChallengeAttempts(e164Phone, challenge, remainingTtlSeconds);
        }
    }

    @Override
    public void deleteChallenge(String e164Phone) {
        StringRedisTemplate redis = getRedisTemplateOrThrow();
        if (redis == null) {
            fallbackStorage.deleteChallenge(e164Phone);
            return;
        }
        try {
            redis.delete(KEY_CHALLENGE_PREFIX + e164Phone);
        } catch (Exception ex) {
            handleRedisUnavailable("deleteChallenge", ex);
            fallbackStorage.deleteChallenge(e164Phone);
        }
    }

    private OtpVerificationResult parseScriptResult(String rawResult) {
        if (rawResult == null || rawResult.isBlank()) {
            return new OtpVerificationResult(OtpVerificationResult.Status.NOT_FOUND, 0);
        }
        String[] parts = rawResult.split(":", 2);
        OtpVerificationResult.Status status = OtpVerificationResult.Status.valueOf(parts[0]);
        int remaining = parts.length > 1 ? Integer.parseInt(parts[1]) : 0;
        return new OtpVerificationResult(status, remaining);
    }

    private String currentHourSlot() {
        return Instant.now().truncatedTo(ChronoUnit.HOURS).toString();
    }
}
