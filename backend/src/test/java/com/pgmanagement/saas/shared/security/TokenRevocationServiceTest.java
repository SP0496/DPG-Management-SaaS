package com.pgmanagement.saas.shared.security;

import com.pgmanagement.saas.modules.auth.sms.SmsProperties;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class TokenRevocationServiceTest {

    @Test
    @SuppressWarnings("unchecked")
    void revokeAndCheckInRedis_storesKeyWithRemainingTtl() {
        SmsProperties props = new SmsProperties();
        props.setAllowInMemoryFallback(false);

        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> valueOps = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(valueOps);
        when(redis.hasKey("auth:revoked:jti:jti-123")).thenReturn(true);

        TokenRevocationService service = new TokenRevocationService(providerWith(redis), props);
        service.revokeAccessToken("jti-123", Instant.now().plusSeconds(120));

        verify(valueOps).set(eq("auth:revoked:jti:jti-123"), eq("1"), any(Duration.class));
        assertThat(service.isAccessTokenRevoked("jti-123")).isTrue();
    }

    @Test
    void whenRedisDownInProdMode_isAccessTokenRevokedFailsClosedAndRevokeThrows() {
        SmsProperties props = new SmsProperties();
        props.setAllowInMemoryFallback(false);

        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.hasKey(any())).thenThrow(new RedisConnectionFailureException("Redis down"));
        when(redis.opsForValue()).thenThrow(new RedisConnectionFailureException("Redis down"));

        TokenRevocationService service = new TokenRevocationService(providerWith(redis), props);

        assertThat(service.isAccessTokenRevoked("any-jti")).isTrue();
        assertThatThrownBy(() -> service.revokeAccessToken("any-jti", Instant.now().plusSeconds(60)))
                .isInstanceOf(ServiceUnavailableException.class);
    }

    private ObjectProvider<StringRedisTemplate> providerWith(StringRedisTemplate template) {
        return new ObjectProvider<>() {
            @Override
            public StringRedisTemplate getObject(Object... args) {
                return template;
            }

            @Override
            public StringRedisTemplate getIfAvailable() {
                return template;
            }

            @Override
            public StringRedisTemplate getIfUnique() {
                return template;
            }

            @Override
            public StringRedisTemplate getObject() {
                return template;
            }
        };
    }
}
