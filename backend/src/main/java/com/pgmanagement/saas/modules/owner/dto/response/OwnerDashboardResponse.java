package com.pgmanagement.saas.modules.owner.dto.response;

import com.pgmanagement.saas.modules.payment.dto.response.PaymentDocumentResponse;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class OwnerDashboardResponse {

    private long totalProperties;
    private long totalRooms;
    private long totalBeds;
    private long occupiedBeds;
    private long vacantBeds;
    private long maintenanceBeds;
    private double occupancyPercentage;
    private long totalResidents;
    private long activeBookings;
    private long heldDepositsPaise;
    private long noticeGivenCount;
    private long pendingKycCount;
    private long openComplaintsCount;
    private long inProgressComplaintsCount;
    private BigDecimal expectedMonthlyRent;
    private BigDecimal collectedThisMonth;
    private BigDecimal pendingRentTotal;
    private BigDecimal overdueRentTotal;
    private long overdueInvoicesCount;
    private long pendingInvitationsCount;
    private long paidResidentsCount;
    private long pendingResidentsCount;
    private long pendingVerificationCount;

    // Stage 3 automated dashboard enrichments
    private long successfulPaymentsCount;
    private long failedPaymentsCount;
    private long prolongedPendingPaymentsCount;
    private long generatedInvoiceDocumentsCount;
    private long generatedReceiptDocumentsCount;
    private long exceptionsCount;

    @Builder.Default
    private List<UpcomingDueSummary> upcomingDueDates = Collections.emptyList();

    @Builder.Default
    private List<RecentPaymentActivityItem> recentPayments = Collections.emptyList();

    @Builder.Default
    private List<PaymentDocumentResponse> recentDocuments = Collections.emptyList();

    @Builder.Default
    private List<OwnerGatewayExceptionItem> gatewayExceptions = Collections.emptyList();

    private AutomatedBillingStatus automatedBillingStatus;

    @Data
    @Builder
    public static class UpcomingDueSummary {
        private UUID invoiceId;
        private String invoiceNumber;
        private UUID residentId;
        private String residentName;
        private String propertyName;
        private String roomNumber;
        private LocalDate dueDate;
        private BigDecimal amountDue;
        private String status;
    }

    @Data
    @Builder
    public static class RecentPaymentActivityItem {
        private UUID paymentId;
        private UUID orderId;
        private UUID invoiceId;
        private String invoiceNumber;
        private UUID residentId;
        private String residentName;
        private String propertyName;
        private String roomNumber;
        private BigDecimal amount;
        private String paymentMethod;
        private String status;
        private String settlementStatus;
        private String referenceNumber;
        private Instant timestamp;
    }

    @Data
    @Builder
    public static class OwnerGatewayExceptionItem {
        private String exceptionType;
        private String severity;
        private String title;
        private String description;
        private UUID orderId;
        private UUID invoiceId;
        private UUID residentId;
        private Instant detectedAt;
    }

    @Data
    @Builder
    public static class AutomatedBillingStatus {
        private Instant lastRunAt;
        private String triggerSource;
        private String status;
        private int invoicesGeneratedCount;
        private int lateFeesAppliedCount;
        private String failureMessage;
    }
}
