package com.pgmanagement.saas.modules.auth.otp;

import com.pgmanagement.saas.modules.auth.sms.MockSmsProvider;
import com.pgmanagement.saas.modules.auth.sms.SmsProperties;

import com.pgmanagement.saas.shared.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OtpPurposeTest {
    private static final String PHONE = "+919876543210";

    private final InMemoryOtpStorage storage = new InMemoryOtpStorage();
    private final MockSmsProvider sms = new MockSmsProvider();

    private OtpService service() {
        SmsProperties props = new SmsProperties();
        props.setOtpHmacSecret("unit-test-only-otp-secret-at-least-32-bytes");
        return new OtpService(storage, sms, props);
    }

    @Test
    void loginCodeCannotApproveBankChange() {
        OtpService otp = service();
        String id = otp.requestOtp(PHONE).challengeId();
        assertThatThrownBy(() -> otp.verifyBankOtp(PHONE, sms.getLastSentOtp(PHONE), id))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void bankCodeWorksOnlyForBankChange() {
        OtpService otp = service();
        String id = otp.requestBankOtp(PHONE).challengeId();
        String code = sms.getLastSentOtp(PHONE);
        assertThatThrownBy(() -> otp.verifyOtp(PHONE, code, id)).isInstanceOf(BadRequestException.class);
        otp.verifyBankOtp(PHONE, code, id);
    }

    @Test
    void secondReservationIsRefusedAndStaleReleaseKeepsNewerChallenge() {
        OtpChallenge first = challenge("first");
        OtpChallenge second = challenge("second");
        assertThat(storage.reserveChallenge(first, 300, 30, 5)).isEqualTo(OtpStorage.Reservation.OK);
        assertThat(storage.reserveChallenge(second, 300, 30, 5)).isEqualTo(OtpStorage.Reservation.COOLDOWN);
        storage.clearCooldown(PHONE);
        assertThat(storage.reserveChallenge(second, 300, 30, 5)).isEqualTo(OtpStorage.Reservation.OK);
        storage.releaseChallenge(first);
        assertThat(storage.getChallengeId(PHONE)).contains("second");
    }

    private OtpChallenge challenge(String id) {
        return new OtpChallenge(id, PHONE, "hash", 0, Instant.now(), Instant.now().plusSeconds(300));
    }
}

