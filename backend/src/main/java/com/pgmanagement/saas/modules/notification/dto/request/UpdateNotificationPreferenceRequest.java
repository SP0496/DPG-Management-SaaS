package com.pgmanagement.saas.modules.notification.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.Data;

@Data
public class UpdateNotificationPreferenceRequest {

    private Boolean dueRemindersEnabled;
    private Boolean overdueRemindersEnabled;
    private Boolean paymentAlertsEnabled;
    private Boolean ownerExceptionAlertsEnabled;

    @Min(value = 1, message = "Overdue repeat cadence must be at least 1 day")
    @Max(value = 30, message = "Overdue repeat cadence cannot exceed 30 days")
    private Integer overdueRepeatDays;
}
