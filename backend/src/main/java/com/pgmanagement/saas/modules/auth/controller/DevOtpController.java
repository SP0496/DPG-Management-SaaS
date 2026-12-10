package com.pgmanagement.saas.modules.auth.controller;

import com.pgmanagement.saas.modules.auth.dto.response.DevOtpResponse;
import com.pgmanagement.saas.modules.auth.otp.OtpChallenge;
import com.pgmanagement.saas.modules.auth.otp.OtpStorage;
import com.pgmanagement.saas.modules.auth.sms.MockSmsProvider;
import com.pgmanagement.saas.modules.auth.sms.SmsProperties;
import com.pgmanagement.saas.modules.auth.sms.SmsProvider;
import com.pgmanagement.saas.shared.dto.ApiResponse;
import com.pgmanagement.saas.shared.exception.ForbiddenException;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import com.pgmanagement.saas.shared.util.PhoneNumberUtils;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Instant;

/**
 * Development/test-only controller for retrieving mock-dispatched OTP challenges
 * from localhost during local/automated QA without logging or modifying /auth/otp/request.
 */
@RestController
@RequestMapping("/dev/auth")
@Profile("(dev | test) & !prod & !production")
@ConditionalOnProperty(prefix = "app.sms.dev-otp-retrieval", name = "enabled", havingValue = "true", matchIfMissing = false)
@RequiredArgsConstructor
@Slf4j
public class DevOtpController {

    private final Environment environment;
    private final SmsProperties smsProperties;
    private final SmsProvider smsProvider;
    private final OtpStorage otpStorage;

    @Value("${app.sms.dev-otp-retrieval.enabled:false}")
    private boolean devOtpRetrievalEnabled;

    @GetMapping("/otp")
    public ResponseEntity<ApiResponse<DevOtpResponse>> getLatestDevOtp(
            @RequestParam("phone") String rawPhone,
            HttpServletRequest request) {

        assertDevRetrievalAllowed(request);

        String normalizedPhone = PhoneNumberUtils.normalizeIndianE164(rawPhone);
        MockSmsProvider mockSmsProvider = (MockSmsProvider) smsProvider;

        OtpChallenge challenge = otpStorage.getChallenge(normalizedPhone)
                .orElseThrow(() -> {
                    mockSmsProvider.removeOtp(normalizedPhone);
                    return new ResourceNotFoundException("No active unconsumed OTP challenge found");
                });

        if (!Instant.now().isBefore(challenge.expiresAt())
                || challenge.attempts() >= smsProperties.getMaxVerifyAttempts()) {
            mockSmsProvider.removeOtp(normalizedPhone);
            throw new ResourceNotFoundException("OTP challenge is expired or locked");
        }

        String otpCode = mockSmsProvider.getLastSentOtp(normalizedPhone);
        if (otpCode == null || otpCode.isBlank()) {
            throw new ResourceNotFoundException("No mock OTP available for active challenge");
        }

        log.debug("[DEV OTP] Loopback OTP retrieval served for {}", maskPhone(normalizedPhone));

        DevOtpResponse payload = DevOtpResponse.builder()
                .challengeId(challenge.challengeId())
                .phone(normalizedPhone)
                .otp(otpCode)
                .expiresAt(challenge.expiresAt())
                .build();

        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(payload, "Development OTP retrieved"));
    }

    private void assertDevRetrievalAllowed(HttpServletRequest request) {
        if (!devOtpRetrievalEnabled
                || environment.acceptsProfiles(Profiles.of("prod", "production"))
                || !environment.acceptsProfiles(Profiles.of("dev", "test"))) {
            throw new ForbiddenException("Development OTP retrieval is disabled");
        }
        if (!"mock".equalsIgnoreCase(smsProperties.getProvider())
                || !(smsProvider instanceof MockSmsProvider)) {
            throw new ForbiddenException("Development OTP retrieval requires mock SMS provider");
        }
        if (!isLoopbackClient(request.getRemoteAddr())) {
            throw new ForbiddenException("Development OTP retrieval is restricted to loopback requests");
        }
    }

    private boolean isLoopbackClient(String remoteAddr) {
        if (remoteAddr == null || remoteAddr.isBlank()) {
            return false;
        }
        try {
            return InetAddress.getByName(remoteAddr).isLoopbackAddress();
        } catch (UnknownHostException ex) {
            return false;
        }
    }

    private String maskPhone(String phone) {
        if (phone == null || phone.length() < 4) {
            return "****";
        }
        return "******" + phone.substring(phone.length() - 4);
    }
}
