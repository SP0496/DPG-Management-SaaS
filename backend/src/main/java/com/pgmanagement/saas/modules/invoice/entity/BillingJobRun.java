package com.pgmanagement.saas.modules.invoice.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "billing_job_runs")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class BillingJobRun {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "job_name", nullable = false, length = 80)
    private String jobName;

    @Column(name = "trigger_source", nullable = false, length = 40)
    private String triggerSource;

    @Column(name = "billing_month")
    private LocalDate billingMonth;

    @Builder.Default
    @Column(name = "processed_count", nullable = false)
    private int processedCount = 0;

    @Builder.Default
    @Column(name = "created_count", nullable = false)
    private int createdCount = 0;

    @Builder.Default
    @Column(name = "skipped_count", nullable = false)
    private int skippedCount = 0;

    @Builder.Default
    @Column(name = "overdue_updated_count", nullable = false)
    private int overdueUpdatedCount = 0;

    @Builder.Default
    @Column(name = "late_fees_applied_count", nullable = false)
    private int lateFeesAppliedCount = 0;

    @Column(nullable = false, length = 30)
    private String status;

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @Column(name = "started_at", nullable = false)
    private Instant startedAt;

    @Column(name = "completed_at")
    private Instant completedAt;
}
