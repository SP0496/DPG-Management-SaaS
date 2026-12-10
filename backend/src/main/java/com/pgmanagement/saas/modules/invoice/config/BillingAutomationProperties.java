package com.pgmanagement.saas.modules.invoice.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

@Data
@ConfigurationProperties(prefix = "app.billing.automation")
public class BillingAutomationProperties {

    private boolean enabled = true;
    private boolean createOnBooking = true;
    private boolean runOnStartup = true;
    private boolean schedulerEnabled = true;
    private boolean autoSettleOnCheckout = true;
    private String dailyCron = "0 15 0 * * *";
    private String reconcileCron = "0 */15 * * * *";
    private String reminderCron = "0 0 9 * * *";
    private int overdueRepeatDays = 7;
}
