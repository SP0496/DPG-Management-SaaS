package com.pgmanagement.saas.modules.auth.sms;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.net.SocketTimeoutException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class TwoFactorSmsProviderTest {

    private static final String SECRET_API_KEY = "super-secret-2factor-key-999";
    private static final String TEST_PHONE_10 = "9876543210";
    private static final String TEST_OTP = "654321";

    private SmsProperties smsProperties;
    private MockRestServiceServer mockServer;
    private TwoFactorSmsProvider twoFactorSmsProvider;
    private ListAppender<ILoggingEvent> logAppender;
    private Logger providerLogger;

    @BeforeEach
    void setUp() {
        smsProperties = new SmsProperties();
        smsProperties.setApiKey(SECRET_API_KEY);
        smsProperties.setTemplateName("STAYLEDGER_OTP");

        RestClient.Builder builder = RestClient.builder().baseUrl("https://2factor.in/API/V1");
        mockServer = MockRestServiceServer.bindTo(builder).build();
        twoFactorSmsProvider = new TwoFactorSmsProvider(smsProperties, builder.build());

        providerLogger = (Logger) LoggerFactory.getLogger(TwoFactorSmsProvider.class);
        logAppender = new ListAppender<>();
        logAppender.start();
        providerLogger.addAppender(logAppender);
    }

    @AfterEach
    void tearDown() {
        providerLogger.detachAppender(logAppender);
    }

    @Test
    void sendOtp_when2FactorReturnsSuccess_succeedsWithoutLoggingSecrets() {
        mockServer.expect(requestTo("https://2factor.in/API/V1/" + SECRET_API_KEY + "/SMS/" + TEST_PHONE_10 + "/" + TEST_OTP + "/STAYLEDGER_OTP"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"Status\":\"Success\",\"Details\":\"session-uuid-1\"}", MediaType.APPLICATION_JSON));

        twoFactorSmsProvider.sendOtp("+91" + TEST_PHONE_10, TEST_OTP);
        mockServer.verify();
        assertNoSensitiveDataLogged();
    }

    @Test
    void sendOtp_when2FactorReturnsError_throwsBadRequestWithoutLoggingSecrets() {
        mockServer.expect(requestTo("https://2factor.in/API/V1/" + SECRET_API_KEY + "/SMS/" + TEST_PHONE_10 + "/" + TEST_OTP + "/STAYLEDGER_OTP"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"Status\":\"Error\",\"Details\":\"Invalid API Key " + SECRET_API_KEY + "\"}", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> twoFactorSmsProvider.sendOtp("+91" + TEST_PHONE_10, TEST_OTP))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("SMS gateway was unable to send verification code");
        mockServer.verify();
        assertNoSensitiveDataLogged();
    }

    @Test
    void sendOtp_whenHttpUnauthorized_doesNotLeakApiKeyOtpOrPhoneInLogs() {
        mockServer.expect(requestTo("https://2factor.in/API/V1/" + SECRET_API_KEY + "/SMS/" + TEST_PHONE_10 + "/" + TEST_OTP + "/STAYLEDGER_OTP"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED)
                        .body("{\"Status\":\"Error\",\"Details\":\"Bad key\"}")
                        .contentType(MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> twoFactorSmsProvider.sendOtp("+91" + TEST_PHONE_10, TEST_OTP))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("SMS service temporarily unavailable");
        mockServer.verify();

        assertNoSensitiveDataLogged();
        assertThat(logAppender.list)
                .extracting(ILoggingEvent::getFormattedMessage)
                .anyMatch(msg -> msg.contains("statusCode=401"));
    }

    @Test
    void sendOtp_whenNetworkTimeoutOccurs_doesNotLeakUrlInLogs() {
        mockServer.expect(requestTo("https://2factor.in/API/V1/" + SECRET_API_KEY + "/SMS/" + TEST_PHONE_10 + "/" + TEST_OTP + "/STAYLEDGER_OTP"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(request -> {
                    throw new ResourceAccessException(
                            "I/O error on POST request for \"https://2factor.in/API/V1/" + SECRET_API_KEY + "/SMS/" + TEST_PHONE_10 + "/" + TEST_OTP + "/STAYLEDGER_OTP\": Read timed out",
                            new SocketTimeoutException("Read timed out"));
                });

        assertThatThrownBy(() -> twoFactorSmsProvider.sendOtp("+91" + TEST_PHONE_10, TEST_OTP))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("SMS service temporarily unavailable");
        mockServer.verify();

        assertNoSensitiveDataLogged();
        assertThat(logAppender.list)
                .extracting(ILoggingEvent::getFormattedMessage)
                .anyMatch(msg -> msg.contains("NETWORK_OR_TIMEOUT"));
    }

    @Test
    void sendOtp_whenApiKeyMissing_throwsIllegalStateException() {
        smsProperties.setApiKey("");
        assertThatThrownBy(() -> twoFactorSmsProvider.sendOtp("+91" + TEST_PHONE_10, TEST_OTP))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("SMS gateway configuration error");
        assertNoSensitiveDataLogged();
    }

    private void assertNoSensitiveDataLogged() {
        for (ILoggingEvent event : logAppender.list) {
            String msg = event.getFormattedMessage();
            assertThat(msg).doesNotContain(SECRET_API_KEY);
            assertThat(msg).doesNotContain(TEST_OTP);
            assertThat(msg).doesNotContain(TEST_PHONE_10);
            assertThat(msg).doesNotContain("https://2factor.in");
        }
    }
}
