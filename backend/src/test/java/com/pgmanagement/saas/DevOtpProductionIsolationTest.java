package com.pgmanagement.saas;

import com.pgmanagement.saas.modules.auth.controller.DevOtpController;
import com.pgmanagement.saas.modules.auth.firebase.FirebaseTokenVerifier;
import com.pgmanagement.saas.modules.auth.otp.InMemoryOtpStorage;
import com.pgmanagement.saas.modules.auth.sms.MockSmsProvider;
import com.pgmanagement.saas.modules.auth.sms.SmsProperties;
import com.pgmanagement.saas.shared.config.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(classes = Application.class, properties = {
        "spring.datasource.url=jdbc:h2:mem:prod_isolation_test_db;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.autoconfigure.exclude=org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration",
        "spring.data.redis.password=test-only-redis-password",
        "BANK_ENCRYPTION_KEY=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
        "app.billing.automation.enabled=false",
        "app.security.jwt.secret=cHJvZC1pc29sYXRpb24tdGVzdC1vbmx5LWp3dC1zZWNyZXQtdmFsdWUtMTIzNDU2Nzg5MDEyMzQ1Njc4OTA=",
        "app.sms.provider=mock",
        "app.whatsapp.provider=mock",
        "app.sms.api-key=test-only-dummy-key",
        "app.sms.otp-hmac-secret=test-only-dedicated-otp-hmac-secret-minimum-32-bytes!!",
        "app.sms.allow-in-memory-fallback=true",
        "app.sms.dev-otp-retrieval.enabled=true",
        "app.firebase.enabled=false",
        "app.security.cors.allowed-origins=http://localhost:3000"
})
@ActiveProfiles("prod")
@AutoConfigureMockMvc
class DevOtpProductionIsolationTest {

    @Autowired
    private ApplicationContext applicationContext;

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    @SuppressWarnings("unused")
    private FirebaseTokenVerifier firebaseTokenVerifier;

    @Configuration
    @EnableConfigurationProperties(SmsProperties.class)
    static class ProfileBeanTestConfig {
    }

    @Test
    void productionProfileCannotLoadOrAccessDevOtpControllerEvenWhenFlagIsEnabled() throws Exception {
        assertThat(applicationContext.getBeansOfType(DevOtpController.class)).isEmpty();
        assertThat(applicationContext.getBeansOfType(MockSmsProvider.class)).isEmpty();
        assertThat(applicationContext.getBeansOfType(com.pgmanagement.saas.modules.resident.whatsapp.MockWhatsAppProvider.class)).isEmpty();
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/auth/otp/request")
                        .contentType("application/json")
                        .content("{\"phone\":\"+919900110099\"}"))
                .andExpect(status().isServiceUnavailable());

        mockMvc.perform(get("/dev/auth/otp")
                        .with(req -> {
                            req.setRemoteAddr("127.0.0.1");
                            return req;
                        })
                        .param("phone", "+919900110099"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/swagger-ui/index.html"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/swagger-ui.html"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void openApiAndSwaggerPermitFlagMatrixEnforcesDefenseInDepth() {
        // prod with springdoc.api-docs.enabled=true alone (env flag unset) -> denied
        SecurityConfig prodNoEnv = newSecurityConfig("prod", true, true, null, null);
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(prodNoEnv, "isApiDocsPermitted")).isFalse();
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(prodNoEnv, "isSwaggerUiPermitted")).isFalse();

        // production alias with springdoc enabled alone -> denied
        SecurityConfig productionNoEnv = newSecurityConfig("production", true, true, null, null);
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(productionNoEnv, "isApiDocsPermitted")).isFalse();
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(productionNoEnv, "isSwaggerUiPermitted")).isFalse();

        // prod with explicit OPENAPI_DOCS_ENABLED=true / SWAGGER_UI_ENABLED=true -> permitted
        SecurityConfig prodExplicitOptIn = newSecurityConfig("prod", true, true, "true", "true");
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(prodExplicitOptIn, "isApiDocsPermitted")).isTrue();
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(prodExplicitOptIn, "isSwaggerUiPermitted")).isTrue();

        // prod with env flags true but springdoc flags false -> still denied
        SecurityConfig prodDisabledSpringdoc = newSecurityConfig("prod", false, false, "true", "true");
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(prodDisabledSpringdoc, "isApiDocsPermitted")).isFalse();
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(prodDisabledSpringdoc, "isSwaggerUiPermitted")).isFalse();

        // prod with mixed flags -> each matcher gated independently
        SecurityConfig prodMixed = newSecurityConfig("prod", true, true, "true", "false");
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(prodMixed, "isApiDocsPermitted")).isTrue();
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(prodMixed, "isSwaggerUiPermitted")).isFalse();

        // dev and test with default enabled springdoc flags (env flags unset) -> permitted
        SecurityConfig devEnabled = newSecurityConfig("dev", true, true, null, null);
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(devEnabled, "isApiDocsPermitted")).isTrue();
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(devEnabled, "isSwaggerUiPermitted")).isTrue();

        SecurityConfig testEnabled = newSecurityConfig("test", true, true, null, null);
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(testEnabled, "isApiDocsPermitted")).isTrue();
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(testEnabled, "isSwaggerUiPermitted")).isTrue();

        // dev with springdoc flags false -> denied
        SecurityConfig devDisabled = newSecurityConfig("dev", false, false, null, null);
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(devDisabled, "isApiDocsPermitted")).isFalse();
        assertThat((Boolean) ReflectionTestUtils.invokeMethod(devDisabled, "isSwaggerUiPermitted")).isFalse();
    }

    private static SecurityConfig newSecurityConfig(
            String profile,
            boolean apiDocsEnabled,
            boolean swaggerUiEnabled,
            String openApiEnvFlag,
            String swaggerUiEnvFlag) {
        MockEnvironment env = new MockEnvironment();
        env.setActiveProfiles(profile);
        if (openApiEnvFlag != null) {
            env.setProperty("OPENAPI_DOCS_ENABLED", openApiEnvFlag);
        }
        if (swaggerUiEnvFlag != null) {
            env.setProperty("SWAGGER_UI_ENABLED", swaggerUiEnvFlag);
        }
        SecurityConfig config = new SecurityConfig(null, null, null, null, env);
        ReflectionTestUtils.setField(config, "apiDocsEnabled", apiDocsEnabled);
        ReflectionTestUtils.setField(config, "swaggerUiEnabled", swaggerUiEnabled);
        return config;
    }

    @Test
    void profileAndPropertyMatrixOnlyActivatesDevOtpControllerInExplicitDevOrTestWithoutProd() {
        ApplicationContextRunner baseRunner = new ApplicationContextRunner()
                .withUserConfiguration(
                        ProfileBeanTestConfig.class,
                        InMemoryOtpStorage.class,
                        MockSmsProvider.class,
                        DevOtpController.class
                );

        // 1. prod profile with enabled=true -> blocked
        baseRunner
                .withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("prod"))
                .withPropertyValues(
                        "app.sms.provider=mock",
                        "app.sms.dev-otp-retrieval.enabled=true"
                )
                .run(ctx -> assertThat(ctx).doesNotHaveBean(DevOtpController.class));

        // 2. combined prod,dev profile with enabled=true -> blocked
        baseRunner
                .withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("prod", "dev"))
                .withPropertyValues(
                        "app.sms.provider=mock",
                        "app.sms.dev-otp-retrieval.enabled=true"
                )
                .run(ctx -> assertThat(ctx).doesNotHaveBean(DevOtpController.class));

        // 3. dev profile with default/disabled flag -> blocked
        baseRunner
                .withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("dev"))
                .withPropertyValues(
                        "app.sms.provider=mock",
                        "app.sms.dev-otp-retrieval.enabled=false"
                )
                .run(ctx -> assertThat(ctx).doesNotHaveBean(DevOtpController.class));

        // 4. dev profile with explicit enabled=true -> active
        baseRunner
                .withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("dev"))
                .withPropertyValues(
                        "app.sms.provider=mock",
                        "app.sms.dev-otp-retrieval.enabled=true"
                )
                .run(ctx -> assertThat(ctx).hasSingleBean(DevOtpController.class));

        // 5. test profile with explicit enabled=true -> active
        baseRunner
                .withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("test"))
                .withPropertyValues(
                        "app.sms.provider=mock",
                        "app.sms.dev-otp-retrieval.enabled=true"
                )
                .run(ctx -> assertThat(ctx).hasSingleBean(DevOtpController.class));
    }
}
