package com.pgmanagement.saas.shared.security;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Encoders;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import javax.crypto.SecretKey;
import java.util.Date;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JwtTokenProviderTest {

    @ParameterizedTest
    @ValueSource(strings = {"ACCESS", "REFRESH"})
    void rejectsCompressedTokensEvenWithValidSignatures(String type) {
        SecretKey key = Jwts.SIG.HS256.key().build();
        JwtTokenProvider provider = new JwtTokenProvider(
                Encoders.BASE64.encode(key.getEncoded()), 60_000, 120_000);
        var token = Jwts.builder()
                .id(UUID.randomUUID().toString())
                .subject(UUID.randomUUID().toString())
                .claim("type", type)
                .expiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(key, Jwts.SIG.HS256);

        String plain = token.compact();
        assertTrue("ACCESS".equals(type)
                ? provider.validateAccessToken(plain)
                : provider.validateRefreshToken(plain));

        for (var algorithm : List.of(Jwts.ZIP.DEF, Jwts.ZIP.GZIP)) {
            String compressed = token.compressWith(algorithm).compact();
            assertFalse(provider.validateAccessToken(compressed), algorithm.getId());
            assertFalse(provider.validateRefreshToken(compressed), algorithm.getId());
        }
    }
}
