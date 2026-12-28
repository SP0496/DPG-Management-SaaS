package com.pgmanagement.saas.modules.auth.otp;

import com.pgmanagement.saas.modules.auth.sms.MockSmsProvider;
import com.pgmanagement.saas.modules.auth.sms.SmsProperties;
import com.pgmanagement.saas.modules.auth.sms.SmsProvider;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

class OtpServiceTest {

    private static final String TEST_HMAC_SECRET = "dedicated-unit-test-otp-hmac-secret-32-bytes!";

    private InMemoryOtpStorage otpStorage;
    private MockSmsProvider mockSmsProvider;
    private SmsProperties smsProperties;
    private OtpService otpService;

    @BeforeEach
    void setUp() {
        otpStorage = new InMemoryOtpStorage();
        mockSmsProvider = new MockSmsProvider();
        smsProperties = new SmsProperties();
        smsProperties.setOtpHmacSecret(TEST_HMAC_SECRET);
        smsProperties.setOtpLength(6);
        smsProperties.setOtpExpirationSeconds(300);
        smsProperties.setResendCooldownSeconds(60);
        smsProperties.setMaxVerifyAttempts(3);
        smsProperties.setHourlyPhoneLimit(5);

        otpService = new OtpService(otpStorage, mockSmsProvider, smsProperties);
    }

    @Test
    void requestOtp_generatesSixDigitOtpAndStoresHmacSha256Challenge() throws Exception {
        String phone = "+919876543210";
        OtpRequestResult result = otpService.requestOtp(phone);

        assertThat(result.challengeId()).isNotNull().isNotBlank();
        assertThat(result.e164Phone()).isEqualTo(phone);
        assertThat(result.expiresInSeconds()).isEqualTo(300);
        assertThat(result.resendCooldownSeconds()).isEqualTo(60);

        String sentOtp = mockSmsProvider.getLastSentOtp(phone);
        assertThat(sentOtp).isNotNull().matches("^\\d{6}$");

        OtpChallenge stored = otpStorage.getChallenge(phone).orElseThrow();
        assertThat(stored.challengeId()).isEqualTo(result.challengeId());
        assertThat(stored.otpHash()).isNotEqualTo(sentOtp);

        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(TEST_HMAC_SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String expectedHmac = HexFormat.of().formatHex(
                mac.doFinal((result.challengeId() + ":" + sentOtp).getBytes(StandardCharsets.UTF_8)));
        assertThat(stored.otpHash()).isEqualTo(expectedHmac);
    }

    @Test
    void validateConfiguration_whenHmacSecretMissingOrTooShort_throwsIllegalStateException() {
        smsProperties.setOtpHmacSecret("short-secret");
        assertThatThrownBy(() -> otpService.validateConfiguration())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("OTP_HMAC_SECRET");
    }

    @Test
    void requestOtp_whenCooldownActive_throwsBadRequestException() {
        String phone = "+919876543210";
        otpService.requestOtp(phone);

        assertThatThrownBy(() -> otpService.requestOtp(phone))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("seconds before requesting another verification code");
    }

    @Test
    void requestOtp_whenHourlyLimitExceeded_throwsBadRequestException() {
        String phone = "+919876543210";
        smsProperties.setResendCooldownSeconds(0);
        smsProperties.setHourlyPhoneLimit(2);

        // Even a zero-second cooldown expires only after the clock advances.
        for (int request = 0; request < 2; request++) {
            otpService.requestOtp(phone);
            await().pollDelay(Duration.ZERO).pollInterval(Duration.ofMillis(10))
                    .atMost(Duration.ofSeconds(2)).until(() -> !otpStorage.isCooldownActive(phone));
        }

        assertThatThrownBy(() -> otpService.requestOtp(phone))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Hourly OTP request limit exceeded");
    }

    @Test
    void verifyOtp_withValidCode_succeedsAndDeletesChallengeSingleUse() {
        String phone = "+919876543210";
        OtpRequestResult result = otpService.requestOtp(phone);
        String sentOtp = mockSmsProvider.getLastSentOtp(phone);

        otpService.verifyOtp(phone, sentOtp, result.challengeId());

        assertThat(otpStorage.getChallenge(phone)).isEmpty();

        assertThatThrownBy(() -> otpService.verifyOtp(phone, sentOtp, result.challengeId()))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Verification code has expired or was not requested");
    }

    @Test
    void verifyOtp_concurrentRequestsWithSameValidOtp_onlyOneSucceeds() throws Exception {
        String phone = "+919876543210";
        OtpRequestResult result = otpService.requestOtp(phone);
        String sentOtp = mockSmsProvider.getLastSentOtp(phone);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);

        Callable<Boolean> task = () -> {
            ready.countDown();
            start.await();
            try {
                otpService.verifyOtp(phone, sentOtp, result.challengeId());
                return true;
            } catch (BadRequestException ex) {
                return false;
            }
        };

        Future<Boolean> f1 = pool.submit(task);
        Future<Boolean> f2 = pool.submit(task);
        ready.await();
        start.countDown();

        List<Boolean> outcomes = List.of(f1.get(), f2.get());
        pool.shutdownNow();

        assertThat(outcomes).containsExactlyInAnyOrder(true, false);
        assertThat(otpStorage.getChallenge(phone)).isEmpty();
    }

    @Test
    void verifyOtp_withIncorrectCode_decrementsRemainingAttemptsAndLocksOut() {
        String phone = "+919876543210";
        OtpRequestResult result = otpService.requestOtp(phone);

        assertThatThrownBy(() -> otpService.verifyOtp(phone, "000000", result.challengeId()))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("2 attempt(s) remaining");

        assertThatThrownBy(() -> otpService.verifyOtp(phone, "000000", result.challengeId()))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("1 attempt(s) remaining");

        assertThatThrownBy(() -> otpService.verifyOtp(phone, "000000", result.challengeId()))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Maximum attempts exceeded");

        assertThat(otpStorage.getChallenge(phone)).isEmpty();
    }

    @Test
    void requestOtp_whenSmsDeliveryFails_rollsBackChallengeCooldownAndHourlyReservation() {
        String phone = "+919876543210";
        smsProperties.setHourlyPhoneLimit(1);

        AtomicBoolean failDelivery = new AtomicBoolean(true);
        List<String> dispatchedOtps = new ArrayList<>();
        SmsProvider flakyProvider = new SmsProvider() {
            @Override
            public String getProviderName() {
                return "flaky";
            }

            @Override
            public void sendOtp(String e164Phone, String otpCode) {
                if (failDelivery.get()) {
                    throw new BadRequestException("SMS service temporarily unavailable. Please try again.");
                }
                dispatchedOtps.add(otpCode);
            }
        };

        OtpService serviceWithFlakySms = new OtpService(otpStorage, flakyProvider, smsProperties);

        assertThatThrownBy(() -> serviceWithFlakySms.requestOtp(phone))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("SMS service temporarily unavailable");

        assertThat(otpStorage.getChallenge(phone)).isEmpty();
        assertThat(otpStorage.isCooldownActive(phone)).isFalse();
        assertThat(otpStorage.isHourlyLimitExceeded(phone, 1)).isFalse();

        // Immediate retry after SMS gateway recovers must succeed without waiting for 60s cooldown or hourly lockout
        failDelivery.set(false);
        OtpRequestResult retryResult = serviceWithFlakySms.requestOtp(phone);
        assertThat(dispatchedOtps).hasSize(1);
        serviceWithFlakySms.verifyOtp(phone, dispatchedOtps.get(0), retryResult.challengeId());
    }
}
