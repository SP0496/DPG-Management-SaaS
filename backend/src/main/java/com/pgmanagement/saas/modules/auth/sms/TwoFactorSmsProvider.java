package com.pgmanagement.saas.modules.auth.sms;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.web.client.ClientHttpRequestFactories;
import org.springframework.boot.web.client.ClientHttpRequestFactorySettings;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.time.Duration;

/**
 * 2Factor SMS gateway integration for sending OTPs to Indian mobile numbers (+91).
 * Uses HTTP POST against 2Factor V1 template endpoint:
 * https://2factor.in/API/V1/{api_key}/SMS/{phone_number}/{otp_val}/{otp_template_name}
 *
 * Security: 2Factor's V1 API carries the API key and OTP in the URL path, so this class
 * NEVER logs exception messages, request URIs, API keys, phone numbers, or OTP codes.
 */
@Component("twoFactorSmsProvider")
@Slf4j
public class TwoFactorSmsProvider implements SmsProvider {

    private static final String BASE_URL = "https://2factor.in/API/V1";

    private final SmsProperties smsProperties;
    private final RestClient restClient;

    @org.springframework.beans.factory.annotation.Autowired
    public TwoFactorSmsProvider(SmsProperties smsProperties, RestClient.Builder restClientBuilder) {
        this.smsProperties = smsProperties;
        ClientHttpRequestFactorySettings settings = ClientHttpRequestFactorySettings.DEFAULTS
                .withConnectTimeout(Duration.ofSeconds(5))
                .withReadTimeout(Duration.ofSeconds(10));
        ClientHttpRequestFactory requestFactory = ClientHttpRequestFactories.get(settings);
        this.restClient = restClientBuilder
                .baseUrl(BASE_URL)
                .requestFactory(requestFactory)
                .build();
    }

    TwoFactorSmsProvider(SmsProperties smsProperties, RestClient restClient) {
        this.smsProperties = smsProperties;
        this.restClient = restClient;
    }

    @Override
    public String getProviderName() {
        return "2factor";
    }

    @Override
    public void sendOtp(String e164Phone, String otpCode) {
        String apiKey = smsProperties.getApiKey();
        if (!StringUtils.hasText(apiKey)) {
            log.error("2Factor SMS dispatch failed: configuration error (missing API key)");
            throw new IllegalStateException("SMS gateway configuration error");
        }

        // Clean phone number: 10 digits or 91 + 10 digits
        String cleanedPhone = e164Phone.replaceAll("[^0-9]", "");
        if (cleanedPhone.startsWith("91") && cleanedPhone.length() == 12) {
            cleanedPhone = cleanedPhone.substring(2);
        }

        String template = StringUtils.hasText(smsProperties.getTemplateName())
                ? smsProperties.getTemplateName().trim()
                : "STAYLEDGER_OTP";

        try {
            TwoFactorResponse response = restClient.post()
                    .uri("/{apiKey}/SMS/{phone}/{otp}/{template}", apiKey.trim(), cleanedPhone, otpCode, template)
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(TwoFactorResponse.class);

            if (response == null || !"Success".equalsIgnoreCase(response.status())) {
                String safeStatus = response != null && response.status() != null ? response.status() : "NULL_RESPONSE";
                log.warn("2Factor SMS gateway rejected dispatch: providerStatus={}", safeStatus);
                throw new BadRequestException("SMS gateway was unable to send verification code. Please try again.");
            }

            log.info("2Factor OTP dispatched successfully");
        } catch (BadRequestException ex) {
            throw ex;
        } catch (RestClientResponseException ex) {
            log.warn("2Factor SMS gateway HTTP error: statusCode={}", ex.getStatusCode().value());
            throw new BadRequestException("SMS service temporarily unavailable. Please try again.");
        } catch (ResourceAccessException ex) {
            log.error("2Factor SMS gateway transport failure: classification=NETWORK_OR_TIMEOUT");
            throw new BadRequestException("SMS service temporarily unavailable. Please try again.");
        } catch (Exception ex) {
            log.error("2Factor SMS gateway unexpected error: classification={}", ex.getClass().getSimpleName());
            throw new BadRequestException("SMS service temporarily unavailable. Please try again.");
        }
    }

    public record TwoFactorResponse(
            @JsonProperty("Status") String status,
            @JsonProperty("Details") String details
    ) {}
}
