package com.pgmanagement.saas.modules.auth.sms;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.util.StringUtils;

@Configuration
@EnableConfigurationProperties(SmsProperties.class)
@RequiredArgsConstructor
@Slf4j
public class SmsConfig {

    private final SmsProperties smsProperties;
    private final MockSmsProvider mockSmsProvider;
    private final TwoFactorSmsProvider twoFactorSmsProvider;

    @Bean
    @Primary
    public SmsProvider activeSmsProvider() {
        String configured = smsProperties.getProvider();
        if ("2factor".equalsIgnoreCase(configured)) {
            if (!StringUtils.hasText(smsProperties.getApiKey())) {
                log.warn("app.sms.provider is set to '2factor' but TWOFACTOR_API_KEY is not configured! Falling back to MockSmsProvider.");
                return mockSmsProvider;
            }
            log.info("Initialized 2Factor SMS gateway provider");
            return twoFactorSmsProvider;
        }

        log.info("Initialized Mock SMS provider (in-memory test mode)");
        return mockSmsProvider;
    }
}
