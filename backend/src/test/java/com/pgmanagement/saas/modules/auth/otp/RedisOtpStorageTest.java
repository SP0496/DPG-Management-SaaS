package com.pgmanagement.saas.modules.auth.otp;

import com.pgmanagement.saas.modules.auth.sms.SmsProperties;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RedisOtpStorageTest {

    @Test
    void whenRedisUnavailableInProductionMode_throwsServiceUnavailableWithoutInMemoryFallback() {
        SmsProperties props = new SmsProperties();
        props.setAllowInMemoryFallback(false);

        RedisOtpStorage storage = new RedisOtpStorage(providerWith(null), props, new InMemoryOtpStorage());

        OtpChallenge challenge = new OtpChallenge(
                "cid-1", "+919876543210", "hash-1", 0, Instant.now(), Instant.now().plusSeconds(300));

        assertThatThrownBy(() -> storage.saveChallenge(challenge, 300))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessageContaining("temporarily unavailable");

        assertThatThrownBy(() -> storage.isCooldownActive("+919876543210"))
                .isInstanceOf(ServiceUnavailableException.class);
    }

    @Test
    void whenRedisThrowsConnectionFailureInProductionMode_throwsServiceUnavailable() {
        SmsProperties props = new SmsProperties();
        props.setAllowInMemoryFallback(false);

        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.hasKey(any())).thenThrow(new RedisConnectionFailureException("Connection refused"));
        when(redis.execute(any(RedisScript.class), anyList(), any(), any(), any()))
                .thenThrow(new RedisConnectionFailureException("Connection refused"));

        RedisOtpStorage storage = new RedisOtpStorage(providerWith(redis), props, new InMemoryOtpStorage());

        assertThatThrownBy(() -> storage.isCooldownActive("+919876543210"))
                .isInstanceOf(ServiceUnavailableException.class);

        assertThatThrownBy(() -> storage.verifyAndConsumeChallenge("+919876543210", "hash", "cid", 3))
                .isInstanceOf(ServiceUnavailableException.class);
    }

    @Test
    void whenRedisUnavailableInDevMode_usesInMemoryFallback() {
        SmsProperties props = new SmsProperties();
        props.setAllowInMemoryFallback(true);

        InMemoryOtpStorage fallback = new InMemoryOtpStorage();
        RedisOtpStorage storage = new RedisOtpStorage(providerWith(null), props, fallback);

        OtpChallenge challenge = new OtpChallenge(
                "cid-dev", "+919876543210", "hash-dev", 0, Instant.now(), Instant.now().plusSeconds(300));
        storage.saveChallenge(challenge, 300);

        OtpVerificationResult res = storage.verifyAndConsumeChallenge("+919876543210", "hash-dev", "cid-dev", 3);
        assertThat(res.status()).isEqualTo(OtpVerificationResult.Status.OK);
    }

    @Test
    void verifyAndConsumeChallenge_executesAtomicLuaScriptAndParsesStatus() {
        SmsProperties props = new SmsProperties();
        props.setAllowInMemoryFallback(false);

        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(RedisScript.class), anyList(), any(), any(), any()))
                .thenReturn("OK:0")
                .thenReturn("INVALID:2")
                .thenReturn("LOCKED:0")
                .thenReturn("NOT_FOUND:0");

        RedisOtpStorage storage = new RedisOtpStorage(providerWith(redis), props, new InMemoryOtpStorage());

        assertThat(storage.verifyAndConsumeChallenge("+919876543210", "h1", "cid", 3))
                .isEqualTo(new OtpVerificationResult(OtpVerificationResult.Status.OK, 0));
        assertThat(storage.verifyAndConsumeChallenge("+919876543210", "h2", "cid", 3))
                .isEqualTo(new OtpVerificationResult(OtpVerificationResult.Status.INVALID, 2));
        assertThat(storage.verifyAndConsumeChallenge("+919876543210", "h3", "cid", 3))
                .isEqualTo(new OtpVerificationResult(OtpVerificationResult.Status.LOCKED, 0));
        assertThat(storage.verifyAndConsumeChallenge("+919876543210", "h4", "cid", 3))
                .isEqualTo(new OtpVerificationResult(OtpVerificationResult.Status.NOT_FOUND, 0));

        verify(redis, org.mockito.Mockito.times(4))
                .execute(any(RedisScript.class), anyList(), any(), any(), any());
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
