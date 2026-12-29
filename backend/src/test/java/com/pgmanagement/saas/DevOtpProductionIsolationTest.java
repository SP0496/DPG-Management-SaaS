package com.pgmanagement.saas;

import com.pgmanagement.saas.modules.auth.controller.DevOtpController;
import com.pgmanagement.saas.modules.auth.firebase.FirebaseTokenVerifier;
import com.pgmanagement.saas.modules.auth.otp.InMemoryOtpStorage;
import com.pgmanagement.saas.modules.auth.sms.MockSmsProvider;
import com.pgmanagement.saas.modules.auth.sms.SmsProperties;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.test.context.ActiveProfiles;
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
