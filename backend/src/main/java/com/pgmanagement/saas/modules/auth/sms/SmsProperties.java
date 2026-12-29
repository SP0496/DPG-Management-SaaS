package com.pgmanagement.saas.modules.auth.sms;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.sms")
@Getter
@Setter
public class SmsProperties {

    private String provider = "disabled";
    private String apiKey;
    private String templateName = "STAYLEDGER_OTP";
    private String otpHmacSecret;
    private boolean allowInMemoryFallback = false;
    private int otpLength = 6;
    private int otpExpirationSeconds = 300;
    private int resendCooldownSeconds = 60;
    private int maxVerifyAttempts = 3;
    private int hourlyPhoneLimit = 5;
}
