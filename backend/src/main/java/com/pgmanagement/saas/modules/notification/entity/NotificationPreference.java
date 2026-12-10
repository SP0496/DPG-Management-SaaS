package com.pgmanagement.saas.modules.notification.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "notification_preferences")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class NotificationPreference {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false, unique = true)
    private UUID userId;

    @Builder.Default
    @Column(name = "due_reminders_enabled", nullable = false)
    private boolean dueRemindersEnabled = true;

    @Builder.Default
    @Column(name = "overdue_reminders_enabled", nullable = false)
    private boolean overdueRemindersEnabled = true;

    @Builder.Default
    @Column(name = "payment_alerts_enabled", nullable = false)
    private boolean paymentAlertsEnabled = true;

    @Builder.Default
    @Column(name = "owner_exception_alerts_enabled", nullable = false)
    private boolean ownerExceptionAlertsEnabled = true;

    @Builder.Default
    @Column(name = "overdue_repeat_days", nullable = false)
    private int overdueRepeatDays = 7;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    @PreUpdate
    void touch() {
        updatedAt = Instant.now();
    }
}
