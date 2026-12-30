package com.pgmanagement.saas.shared.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ProductionRedisPasswordValidatorTest {

    @Test
    void rejectsNullEmptyAndWhitespacePasswordInProdProfile() {
        MockEnvironment prod = environmentWithProfiles("prod");

        assertThatThrownBy(() -> new ProductionRedisPasswordValidator(null, prod))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("REDIS_PASSWORD must be configured and non-blank in production profiles");

        assertThatThrownBy(() -> new ProductionRedisPasswordValidator("", prod))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("REDIS_PASSWORD must be configured and non-blank in production profiles");

        assertThatThrownBy(() -> new ProductionRedisPasswordValidator("   \t\n ", prod))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("REDIS_PASSWORD must be configured and non-blank in production profiles");
    }

    @Test
    void rejectsBlankPasswordInProductionAliasAndCombinedProdDevProfiles() {
        MockEnvironment production = environmentWithProfiles("production");
        assertThatThrownBy(() -> new ProductionRedisPasswordValidator("", production))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("REDIS_PASSWORD must be configured and non-blank in production profiles");

        MockEnvironment combined = environmentWithProfiles("prod", "dev");
        assertThatThrownBy(() -> new ProductionRedisPasswordValidator(" ", combined))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("REDIS_PASSWORD must be configured and non-blank in production profiles");
    }

    @Test
    void acceptsNonBlankPasswordInProductionProfiles() {
        assertThatCode(() -> new ProductionRedisPasswordValidator(
                "strong-redis-password", environmentWithProfiles("prod")))
                .doesNotThrowAnyException();

        assertThatCode(() -> new ProductionRedisPasswordValidator(
                "strong-redis-password", environmentWithProfiles("production")))
                .doesNotThrowAnyException();
    }

    @Test
    void permitsBlankPasswordInDevAndTestProfiles() {
        assertThatCode(() -> new ProductionRedisPasswordValidator(
                "", environmentWithProfiles("dev")))
                .doesNotThrowAnyException();

        assertThatCode(() -> new ProductionRedisPasswordValidator(
                null, environmentWithProfiles("test")))
                .doesNotThrowAnyException();
    }

    private static MockEnvironment environmentWithProfiles(String... profiles) {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles(profiles);
        return environment;
    }
}
