package com.pgmanagement.saas.modules.auth.sms;

import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Mock SMS provider for development and testing environments.
 * Retains dispatched OTPs in memory for automated test verification without sending real SMS.
 */
@Component("mockSmsProvider")
@Profile("(dev | test) & !prod & !production")
@Slf4j
public class MockSmsProvider implements SmsProvider {

    private final Map<String, String> inMemorySentOtps = new ConcurrentHashMap<>();

    @Override
    public String getProviderName() {
        return "mock";
    }

    @Override
    public void sendOtp(String e164Phone, String otpCode) {
        inMemorySentOtps.put(e164Phone, otpCode);
        log.info("[MOCK SMS] Dispatched OTP challenge to mobile number {}", maskPhone(e164Phone));
    }

    public String getLastSentOtp(String e164Phone) {
        return inMemorySentOtps.get(e164Phone);
    }

    public void removeOtp(String e164Phone) {
        if (e164Phone != null) {
            inMemorySentOtps.remove(e164Phone);
        }
    }

    public void clear() {
        inMemorySentOtps.clear();
    }

    private String maskPhone(String phone) {
        if (phone == null || phone.length() < 7) {
            return "******";
        }
        return phone.substring(0, 3) + "******" + phone.substring(phone.length() - 4);
    }
}
