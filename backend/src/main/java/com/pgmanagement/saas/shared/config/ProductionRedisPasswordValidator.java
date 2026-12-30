package com.pgmanagement.saas.shared.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

/**
 * Fails fast during startup when a production profile runs without a configured Redis password.
 */
@Component
public class ProductionRedisPasswordValidator {

    public ProductionRedisPasswordValidator(
            @Value("${spring.data.redis.password:}") String redisPassword,
            Environment environment) {
        if (environment.acceptsProfiles(Profiles.of("prod", "production"))
                && (redisPassword == null || redisPassword.isBlank())) {
            throw new IllegalStateException(
                    "REDIS_PASSWORD must be configured and non-blank in production profiles");
        }
    }
}
