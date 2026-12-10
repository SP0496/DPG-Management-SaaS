package com.pgmanagement.saas.modules.notification.dto.response;

import com.pgmanagement.saas.modules.notification.entity.NotificationPreference;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.UUID;

@Data
@Builder
public class NotificationPreferenceResponse {

    private UUID userId;
    private boolean dueRemindersEnabled;
    private boolean overdueRemindersEnabled;
    private boolean paymentAlertsEnabled;
    private boolean ownerExceptionAlertsEnabled;
    private int overdueRepeatDays;
    private Instant updatedAt;

    public static NotificationPreferenceResponse from(NotificationPreference pref) {
        return NotificationPreferenceResponse.builder()
                .userId(pref.getUserId())
                .dueRemindersEnabled(pref.isDueRemindersEnabled())
                .overdueRemindersEnabled(pref.isOverdueRemindersEnabled())
                .paymentAlertsEnabled(pref.isPaymentAlertsEnabled())
                .ownerExceptionAlertsEnabled(pref.isOwnerExceptionAlertsEnabled())
                .overdueRepeatDays(pref.getOverdueRepeatDays())
                .updatedAt(pref.getUpdatedAt())
                .build();
    }
}
