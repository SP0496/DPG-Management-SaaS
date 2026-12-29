package com.pgmanagement.saas.modules.auth.sms;

import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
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
    private final ObjectProvider<MockSmsProvider> mockSmsProvider;
    private final TwoFactorSmsProvider twoFactorSmsProvider;

    @Bean
    @Primary
    public SmsProvider activeSmsProvider() {
        String configured = smsProperties.getProvider();
        if ("2factor".equalsIgnoreCase(configured) && StringUtils.hasText(smsProperties.getApiKey())) {
            return twoFactorSmsProvider;
        }
        if ("mock".equalsIgnoreCase(configured) && mockSmsProvider.getIfAvailable() != null) {
            return mockSmsProvider.getObject();
        }

        log.warn("SMS OTP is disabled. Check SMS provider configuration and active profiles.");
        return new SmsProvider() {
            public String getProviderName() { return "disabled"; }
            public void sendOtp(String phone, String code) {
                throw new ServiceUnavailableException("SMS authentication is not configured");
            }
        };
    }
}
