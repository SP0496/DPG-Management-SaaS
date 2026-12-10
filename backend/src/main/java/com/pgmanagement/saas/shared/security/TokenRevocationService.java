package com.pgmanagement.saas.shared.security;

import com.pgmanagement.saas.modules.auth.sms.SmsProperties;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Redis-backed JTI revocation store for access tokens invalidated on logout.
 * Entries expire automatically when the access token's original TTL elapses.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class TokenRevocationService {

    private static final String KEY_REVOKED_JTI_PREFIX = "auth:revoked:jti:";

    private final ObjectProvider<StringRedisTemplate> redisTemplateProvider;
    private final SmsProperties smsProperties;
    private final Map<String, Instant> devFallbackRevokedJtis = new ConcurrentHashMap<>();

    public void revokeAccessToken(String jti, Instant expiresAt) {
        if (!StringUtils.hasText(jti) || expiresAt == null) {
            return;
        }
        Duration ttl = Duration.between(Instant.now(), expiresAt);
        if (ttl.isZero() || ttl.isNegative()) {
            return;
        }

        StringRedisTemplate redis = getRedisOrFallback("revokeAccessToken");
        if (redis == null) {
            devFallbackRevokedJtis.put(jti, expiresAt);
            return;
        }

        try {
            redis.opsForValue().set(KEY_REVOKED_JTI_PREFIX + jti, "1", ttl);
        } catch (Exception ex) {
            if (smsProperties.isAllowInMemoryFallback()) {
                log.warn("Redis unavailable during revokeAccessToken, using dev/test fallback: {}", ex.getClass().getSimpleName());
                devFallbackRevokedJtis.put(jti, expiresAt);
                return;
            }
            log.error("Redis unavailable during access-token revocation: classification={}", ex.getClass().getSimpleName());
            throw new ServiceUnavailableException("Logout revocation service temporarily unavailable. Please try again.");
        }
    }

    public boolean isAccessTokenRevoked(String jti) {
        if (!StringUtils.hasText(jti)) {
            return false;
        }

        StringRedisTemplate redis = null;
        try {
            redis = redisTemplateProvider.getIfAvailable();
        } catch (Exception ex) {
            if (smsProperties.isAllowInMemoryFallback()) {
                return isRevokedInFallback(jti);
            }
            log.error("Redis unavailable during JTI revocation check (fail-closed): classification={}", ex.getClass().getSimpleName());
            return true;
        }

        if (redis == null) {
            if (smsProperties.isAllowInMemoryFallback()) {
                return isRevokedInFallback(jti);
            }
            log.error("Redis template unavailable during JTI revocation check (fail-closed)");
            return true;
        }

        try {
            return Boolean.TRUE.equals(redis.hasKey(KEY_REVOKED_JTI_PREFIX + jti));
        } catch (Exception ex) {
            if (smsProperties.isAllowInMemoryFallback()) {
                return isRevokedInFallback(jti);
            }
            log.error("Redis error during JTI revocation check (fail-closed): classification={}", ex.getClass().getSimpleName());
            return true;
        }
    }

    private StringRedisTemplate getRedisOrFallback(String op) {
        StringRedisTemplate redis = null;
        try {
            redis = redisTemplateProvider.getIfAvailable();
        } catch (Exception ex) {
            if (smsProperties.isAllowInMemoryFallback()) {
                return null;
            }
            throw new ServiceUnavailableException("Authentication revocation store unavailable.");
        }
        if (redis == null && !smsProperties.isAllowInMemoryFallback()) {
            log.error("Redis unavailable during {}: TEMPLATE_UNAVAILABLE", op);
            throw new ServiceUnavailableException("Authentication revocation store unavailable.");
        }
        return redis;
    }

    private boolean isRevokedInFallback(String jti) {
        Instant expiresAt = devFallbackRevokedJtis.get(jti);
        if (expiresAt == null) {
            return false;
        }
        if (Instant.now().isAfter(expiresAt)) {
            devFallbackRevokedJtis.remove(jti);
            return false;
        }
        return true;
    }
}
