package com.pgmanagement.saas.modules.payment.gateway;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "app.payment")
@Getter
@Setter
public class PaymentGatewayProperties {

    private String provider = "EASEBUZZ";
    private String publicCallbackBaseUrl = "http://10.0.2.2:8080/api/v1";
    private Easebuzz easebuzz = new Easebuzz();

    @Getter
    @Setter
    public static class Easebuzz {
        private String env = "test";
        private String key = "";
        private String salt = "";
        private String payBaseUrl = "";
        private String dashboardBaseUrl = "";
        private boolean slicesEnabled = false;
        private boolean subMerchantEnabled = false;
        private boolean seamlessUpiEnabled = false;
        private boolean requireOwnerOnboarding = false;

        public boolean isConfigured() {
            return key != null && !key.isBlank() && salt != null && !salt.isBlank();
        }

        public boolean isProduction() {
            return "prod".equalsIgnoreCase(env) || "production".equalsIgnoreCase(env);
        }

        public String resolvePayBaseUrl() {
            if (payBaseUrl != null && !payBaseUrl.isBlank()) {
                return trimTrailingSlash(payBaseUrl);
            }
            return isProduction() ? "https://pay.easebuzz.in" : "https://testpay.easebuzz.in";
        }

        public String resolveDashboardBaseUrl() {
            if (dashboardBaseUrl != null && !dashboardBaseUrl.isBlank()) {
                return trimTrailingSlash(dashboardBaseUrl);
            }
            return isProduction() ? "https://dashboard.easebuzz.in" : "https://testdashboard.easebuzz.in";
        }

        private String trimTrailingSlash(String url) {
            String trimmed = url.trim();
            while (trimmed.endsWith("/")) {
                trimmed = trimmed.substring(0, trimmed.length() - 1);
            }
            return trimmed;
        }
    }
}
