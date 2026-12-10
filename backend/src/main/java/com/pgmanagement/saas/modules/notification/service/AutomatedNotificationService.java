package com.pgmanagement.saas.modules.notification.service;

import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.invoice.config.BillingAutomationProperties;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.notification.entity.NotificationPreference;
import com.pgmanagement.saas.modules.notification.entity.NotificationType;
import com.pgmanagement.saas.modules.owner.entity.GatewayKycStatus;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.Payment;
import com.pgmanagement.saas.modules.payment.entity.PaymentOrder;
import com.pgmanagement.saas.modules.payment.gateway.PaymentGatewayProperties;
import com.pgmanagement.saas.modules.payment.repository.PaymentOrderRepository;
import com.pgmanagement.saas.modules.property.entity.Property;
import com.pgmanagement.saas.modules.property.repository.PropertyRepository;
import com.pgmanagement.saas.modules.room.entity.Room;
import com.pgmanagement.saas.modules.room.repository.RoomRepository;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Automates deduplicated Resident rent/payment notifications and Owner exception alerts
 * on startup catch-up, scheduled sweeps, and payment lifecycle events.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class AutomatedNotificationService {

    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");
    private static final long PROLONGED_PENDING_MINUTES = 30L;

    private final BillingAutomationProperties automationProperties;
    private final PaymentGatewayProperties gatewayProperties;
    private final NotificationService notificationService;
    private final InvoiceRepository invoiceRepository;
    private final PaymentOrderRepository paymentOrderRepository;
    private final PropertyRepository propertyRepository;
    private final OwnerProfileRepository ownerProfileRepository;
    private final BookingRepository bookingRepository;
    private final RoomRepository roomRepository;
    private final UserRepository userRepository;

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        if (!automationProperties.isEnabled() || !automationProperties.isRunOnStartup()) {
            return;
        }
        try {
            NotificationSweepResult result = runAutomatedNotificationSweep(
                    LocalDate.now(INDIA_ZONE), Instant.now());
            log.info("Startup notification catch-up complete: residentSent={}, ownerAlertsSent={}",
                    result.residentNotificationsSent(), result.ownerAlertsSent());
        } catch (RuntimeException ex) {
            log.error("Startup notification catch-up failed", ex);
        }
    }

    @Scheduled(cron = "${app.billing.automation.reminder-cron:0 0 9 * * *}", zone = "Asia/Kolkata")
    public void runDailyReminderSweep() {
        if (!automationProperties.isEnabled() || !automationProperties.isSchedulerEnabled()) {
            return;
        }
        try {
            runDueAndOverdueReminders(LocalDate.now(INDIA_ZONE));
        } catch (RuntimeException ex) {
            log.error("Scheduled daily rent reminder sweep failed", ex);
        }
    }

    @Scheduled(cron = "${app.billing.automation.reconcile-cron:0 */15 * * * *}", zone = "Asia/Kolkata")
    public void runExceptionMonitorSweep() {
        if (!automationProperties.isEnabled() || !automationProperties.isSchedulerEnabled()) {
            return;
        }
        try {
            checkProlongedPendingOrders(Instant.now());
            checkOwnerOnboardingExceptions(LocalDate.now(INDIA_ZONE));
        } catch (RuntimeException ex) {
            log.error("Scheduled payment exception sweep failed", ex);
        }
    }

    @Transactional
    public NotificationSweepResult runAutomatedNotificationSweep(LocalDate asOfDate, Instant now) {
        int residentSent = runDueAndOverdueReminders(asOfDate);
        NotificationSweepResult pendingRes = checkProlongedPendingOrders(now);
        int ownerOnboarding = checkOwnerOnboardingExceptions(asOfDate);
        return new NotificationSweepResult(
                residentSent + pendingRes.residentNotificationsSent(),
                pendingRes.ownerAlertsSent() + ownerOnboarding
        );
    }

    @Transactional
    public int runDueAndOverdueReminders(LocalDate asOfDate) {
        LocalDate today = asOfDate != null ? asOfDate : LocalDate.now(INDIA_ZONE);
        List<RentInvoice> openInvoices = invoiceRepository.findAllByStatusIn(
                List.of(InvoiceStatus.ISSUED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE));
        if (openInvoices.isEmpty()) {
            return 0;
        }

        Map<UUID, Property> propertyCache = new HashMap<>();
        int sentCount = 0;

        for (RentInvoice invoice : openInvoices) {
            if (invoice.getDueDate() == null) {
                continue;
            }
            long outstandingPaise = Math.max(0L, resolveTotalPaise(invoice) - resolvePaidPaise(invoice));
            if (outstandingPaise <= 0L) {
                continue;
            }

            Property property = propertyCache.computeIfAbsent(
                    invoice.getPropertyId(), id -> propertyRepository.findById(id).orElse(null));
            int graceDays = property != null ? Math.max(0, property.getGracePeriodDays()) : 0;
            String propertyName = property != null ? property.getName() : "PG Property";
            NotificationPreference pref = notificationService.getEffectivePreference(
                    invoice.getResidentId(), Role.RESIDENT);
            String amountFormatted = MoneyUtils.formatInrFromPaise(outstandingPaise);

            LocalDate dueDate = invoice.getDueDate();
            LocalDate reminderWindowStart = dueDate.minusDays(2);
            LocalDate overdueStartDate = dueDate.plusDays(graceDays + 1L);

            if (!today.isBefore(reminderWindowStart) && today.isBefore(dueDate)) {
                if (pref.isDueRemindersEnabled() && notificationService.sendDeduplicatedNotification(
                        "RESIDENT:DUE_SOON:" + invoice.getId() + ":" + dueDate,
                        invoice.getResidentId(),
                        invoice.getOwnerId(),
                        invoice.getId(),
                        null,
                        "Upcoming Rent Due Reminder",
                        "Rent of " + amountFormatted + " for " + propertyName
                                + " (" + invoice.getInvoiceNumber() + ") is due on " + dueDate + ".",
                        NotificationType.INVOICE,
                        invoice.getId(),
                        "RENT_DUE_SOON",
                        null)) {
                    sentCount++;
                }
            } else if (!today.isBefore(dueDate) && today.isBefore(overdueStartDate)
                    && invoice.getStatus() != InvoiceStatus.OVERDUE) {
                if (pref.isDueRemindersEnabled() && notificationService.sendDeduplicatedNotification(
                        "RESIDENT:DUE_TODAY:" + invoice.getId() + ":" + dueDate,
                        invoice.getResidentId(),
                        invoice.getOwnerId(),
                        invoice.getId(),
                        null,
                        "Rent Due Today",
                        "Your rent payment of " + amountFormatted + " for " + propertyName
                                + " (" + invoice.getInvoiceNumber() + ") is due today (" + dueDate + ").",
                        NotificationType.INVOICE,
                        invoice.getId(),
                        "RENT_DUE_TODAY",
                        null)) {
                    sentCount++;
                }
            } else if (invoice.getStatus() == InvoiceStatus.OVERDUE || !today.isBefore(overdueStartDate)) {
                if (pref.isOverdueRemindersEnabled()) {
                    if (notificationService.sendDeduplicatedNotification(
                            "RESIDENT:OVERDUE:" + invoice.getId(),
                            invoice.getResidentId(),
                            invoice.getOwnerId(),
                            invoice.getId(),
                            null,
                            "Rent Invoice Overdue",
                            "Rent obligation " + invoice.getInvoiceNumber() + " (" + amountFormatted
                                    + ") for " + propertyName + " is overdue. Please complete payment via GrihaSutra.",
                            NotificationType.INVOICE,
                            invoice.getId(),
                            "RENT_OVERDUE",
                            null)) {
                        sentCount++;
                    }

                    int repeatDays = pref.getOverdueRepeatDays() > 0
                            ? pref.getOverdueRepeatDays()
                            : Math.max(1, automationProperties.getOverdueRepeatDays());
                    long daysSinceOverdue = ChronoUnit.DAYS.between(overdueStartDate, today);
                    if (daysSinceOverdue >= repeatDays) {
                        long cycle = daysSinceOverdue / repeatDays;
                        if (notificationService.sendDeduplicatedNotification(
                                "RESIDENT:OVERDUE_FOLLOWUP:" + invoice.getId() + ":CYCLE:" + cycle,
                                invoice.getResidentId(),
                                invoice.getOwnerId(),
                                invoice.getId(),
                                null,
                                "Overdue Rent Reminder",
                                "Reminder: " + amountFormatted + " for " + propertyName
                                        + " (" + invoice.getInvoiceNumber() + ") remains overdue ("
                                        + daysSinceOverdue + " days past grace period).",
                                NotificationType.INVOICE,
                                invoice.getId(),
                                "RENT_OVERDUE_FOLLOWUP",
                                null)) {
                            sentCount++;
                        }
                    }
                }
            }
        }
        return sentCount;
    }

    @Transactional
    public NotificationSweepResult checkProlongedPendingOrders(Instant now) {
        Instant cutoff = (now != null ? now : Instant.now()).minus(PROLONGED_PENDING_MINUTES, ChronoUnit.MINUTES);
        List<PaymentOrder> openOrders = paymentOrderRepository.findAllByStatusInOrderByCreatedAtAsc(
                EnumSet.of(GatewayPaymentStatus.CREATED, GatewayPaymentStatus.PENDING, GatewayPaymentStatus.PROCESSING));

        int residentSent = 0;
        int ownerSent = 0;
        for (PaymentOrder order : openOrders) {
            if (order.getCreatedAt() == null || order.getCreatedAt().isAfter(cutoff)) {
                continue;
            }
            if (order.getStatus() == GatewayPaymentStatus.CREATED) {
                continue;
            }
            String amountFormatted = MoneyUtils.formatInrFromPaise(order.getAmountPaise());
            User resident = userRepository.findById(order.getResidentId()).orElse(null);
            String residentName = resident != null ? resident.getFullName() : "Resident";

            NotificationPreference resPref = notificationService.getEffectivePreference(
                    order.getResidentId(), Role.RESIDENT);
            if (resPref.isPaymentAlertsEnabled() && notificationService.sendDeduplicatedNotification(
                    "RESIDENT:PAYMENT_PENDING_PROLONGED:" + order.getId(),
                    order.getResidentId(),
                    order.getOwnerId(),
                    order.getInvoiceId(),
                    order.getId(),
                    "Payment Verification Still Pending",
                    "Your Easebuzz payment of " + amountFormatted + " (Ref: " + order.getMerchantTxnId()
                            + ") has been pending for over 30 minutes. Open My Payments to check live status.",
                    NotificationType.PAYMENT,
                    order.getId(),
                    "GATEWAY_PAYMENT_PENDING_PROLONGED",
                    order.getId())) {
                residentSent++;
            }

            NotificationPreference ownerPref = notificationService.getEffectivePreference(
                    order.getOwnerId(), Role.OWNER);
            if (ownerPref.isOwnerExceptionAlertsEnabled() && notificationService.sendDeduplicatedNotification(
                    "OWNER:EXCEPTION:PAYMENT_PENDING_PROLONGED:" + order.getId(),
                    order.getOwnerId(),
                    order.getOwnerId(),
                    order.getInvoiceId(),
                    order.getId(),
                    "Payment Stuck in Pending / Processing",
                    residentName + "'s payment of " + amountFormatted + " (Ref: " + order.getMerchantTxnId()
                            + ") has been stuck in " + order.getStatus().name() + " for >30 minutes.",
                    NotificationType.PAYMENT,
                    order.getId(),
                    "OWNER_EXCEPTION_STUCK_PAYMENT",
                    order.getId())) {
                ownerSent++;
            }
        }
        return new NotificationSweepResult(residentSent, ownerSent);
    }

    @Transactional
    public int checkOwnerOnboardingExceptions(LocalDate asOfDate) {
        LocalDate today = asOfDate != null ? asOfDate : LocalDate.now(INDIA_ZONE);
        String monthKey = today.toString().substring(0, 7);

        Set<UUID> activeOwnerIds = new HashSet<>();
        for (Booking booking : bookingRepository.findAllByStatusIn(List.of(BookingStatus.ACTIVE, BookingStatus.NOTICE_GIVEN))) {
            activeOwnerIds.add(booking.getOwnerId());
        }

        int ownerSent = 0;
        for (UUID ownerId : activeOwnerIds) {
            NotificationPreference ownerPref = notificationService.getEffectivePreference(ownerId, Role.OWNER);
            if (!ownerPref.isOwnerExceptionAlertsEnabled()) {
                continue;
            }
            OwnerProfile profile = ownerProfileRepository.findByUserId(ownerId).orElse(null);
            String issue = detectOnboardingIssue(profile);
            if (issue == null) {
                continue;
            }
            if (notificationService.sendDeduplicatedNotification(
                    "OWNER:EXCEPTION:ONBOARDING_INCOMPLETE:" + ownerId + ":" + monthKey,
                    ownerId,
                    ownerId,
                    null,
                    null,
                    "Easebuzz Gateway Onboarding Attention Required",
                    issue,
                    NotificationType.PAYMENT,
                    ownerId,
                    "OWNER_EXCEPTION_ONBOARDING",
                    null)) {
                ownerSent++;
            }
        }
        return ownerSent;
    }

    @Transactional
    public void notifyVerifiedPaymentSuccess(
            PaymentOrder order, Payment payment, RentInvoice invoice, String receiptNumber, String reference) {
        if (payment == null || invoice == null) {
            return;
        }
        Property prop = propertyRepository.findById(invoice.getPropertyId()).orElse(null);
        Booking booking = bookingRepository.findById(invoice.getBookingId()).orElse(null);
        Room room = booking != null ? roomRepository.findById(booking.getRoomId()).orElse(null) : null;
        User resident = userRepository.findById(payment.getResidentId()).orElse(null);

        String propertyName = prop != null ? prop.getName() : "PG Property";
        String roomNo = room != null ? room.getRoomNumber() : "-";
        String residentName = resident != null ? resident.getFullName() : "Resident";
        long amountPaise = MoneyUtils.toPaise(payment.getAmount());
        String amountFormatted = MoneyUtils.formatInrFromPaise(amountPaise);
        UUID orderId = order != null ? order.getId() : null;

        NotificationPreference resPref = notificationService.getEffectivePreference(
                payment.getResidentId(), Role.RESIDENT);
        if (resPref.isPaymentAlertsEnabled()) {
            notificationService.sendDeduplicatedNotification(
                    "RESIDENT:PAYMENT_SUCCESS:" + payment.getId(),
                    payment.getResidentId(),
                    payment.getOwnerId(),
                    invoice.getId(),
                    orderId,
                    "Payment Received",
                    "Rent payment of " + amountFormatted + " for " + propertyName + " Room " + roomNo
                            + " (" + invoice.getInvoiceNumber() + ") is confirmed. Receipt #" + receiptNumber
                            + (reference != null ? (", Ref: " + reference) : "") + ".",
                    NotificationType.PAYMENT,
                    orderId != null ? orderId : payment.getId(),
                    "GATEWAY_PAYMENT_SUCCESS",
                    orderId
            );
        }

        // Notify Owner about routine successful payment ONLY when an explicit preference opts into it
        if (order != null && notificationService.isOwnerRoutinePaymentAlertEnabled(payment.getOwnerId())) {
            notificationService.sendDeduplicatedNotification(
                    "OWNER:PAYMENT_RECEIVED:" + payment.getId(),
                    payment.getOwnerId(),
                    payment.getOwnerId(),
                    invoice.getId(),
                    orderId,
                    "Rent Payment Received",
                    residentName + " paid " + amountFormatted + " via " + order.getSelectedMethod().name()
                            + " for " + propertyName + " Room " + roomNo
                            + " | Receipt #" + receiptNumber + ".",
                    NotificationType.PAYMENT,
                    orderId,
                    "GATEWAY_PAYMENT_RECEIVED",
                    orderId
            );
        }
    }

    @Transactional
    public void notifyGatewayFailure(PaymentOrder order) {
        if (order == null) {
            return;
        }
        String amountFormatted = MoneyUtils.formatInrFromPaise(order.getAmountPaise());
        String reason = (order.getFailureReason() != null && !order.getFailureReason().isBlank())
                ? order.getFailureReason()
                : "Gateway transaction failed";

        NotificationPreference resPref = notificationService.getEffectivePreference(
                order.getResidentId(), Role.RESIDENT);
        if (resPref.isPaymentAlertsEnabled()) {
            notificationService.sendDeduplicatedNotification(
                    "RESIDENT:PAYMENT_FAILED:" + order.getId(),
                    order.getResidentId(),
                    order.getOwnerId(),
                    order.getInvoiceId(),
                    order.getId(),
                    "Rent Payment Failed",
                    "Payment of " + amountFormatted + " could not be completed: " + reason + ".",
                    NotificationType.PAYMENT,
                    order.getId(),
                    "GATEWAY_PAYMENT_FAILED",
                    order.getId()
            );
        }

        NotificationPreference ownerPref = notificationService.getEffectivePreference(
                order.getOwnerId(), Role.OWNER);
        if (ownerPref.isOwnerExceptionAlertsEnabled()) {
            User resident = userRepository.findById(order.getResidentId()).orElse(null);
            String residentName = resident != null ? resident.getFullName() : "Resident";
            notificationService.sendDeduplicatedNotification(
                    "OWNER:EXCEPTION:PAYMENT_FAILED:" + order.getId(),
                    order.getOwnerId(),
                    order.getOwnerId(),
                    order.getInvoiceId(),
                    order.getId(),
                    "Payment Exception: Transaction Failed",
                    residentName + "'s payment of " + amountFormatted + " (Ref: " + order.getMerchantTxnId()
                            + ") failed: " + reason + ".",
                    NotificationType.PAYMENT,
                    order.getId(),
                    "OWNER_EXCEPTION_PAYMENT_FAILED",
                    order.getId()
            );
        }
    }

    @Transactional
    public void notifyReconciliationFailure(PaymentOrder order, String errorMessage) {
        if (order == null) {
            return;
        }
        NotificationPreference ownerPref = notificationService.getEffectivePreference(
                order.getOwnerId(), Role.OWNER);
        if (!ownerPref.isOwnerExceptionAlertsEnabled()) {
            return;
        }
        String dayKey = LocalDate.now(INDIA_ZONE).toString();
        String details = (errorMessage != null && !errorMessage.isBlank())
                ? errorMessage
                : "Unable to reconcile transaction status with Easebuzz";
        notificationService.sendDeduplicatedNotification(
                "OWNER:EXCEPTION:RECONCILE_FAILED:" + order.getId() + ":" + dayKey,
                order.getOwnerId(),
                order.getOwnerId(),
                order.getInvoiceId(),
                order.getId(),
                "Payment Reconciliation Failure",
                "Failed reconciling gateway order " + order.getMerchantTxnId()
                        + " (" + MoneyUtils.formatInrFromPaise(order.getAmountPaise()) + "): " + details,
                NotificationType.PAYMENT,
                order.getId(),
                "OWNER_EXCEPTION_RECONCILE_FAILED",
                order.getId()
        );
    }

    public String detectOnboardingIssue(OwnerProfile profile) {
        PaymentGatewayProperties.Easebuzz cfg = gatewayProperties.getEasebuzz();
        if (profile == null) {
            return "Owner business profile & Easebuzz merchant onboarding have not been configured.";
        }
        if (profile.getGatewayKycStatus() == GatewayKycStatus.REJECTED) {
            return "Owner Easebuzz merchant KYC is REJECTED. Update merchant details to continue settlements.";
        }
        if (cfg.isSlicesEnabled() && (!profile.isGatewaySlicesEnabled()
                || profile.getGatewaySplitLabel() == null || profile.getGatewaySplitLabel().isBlank())) {
            return "Easebuzz Slices marketplace split is enabled, but your Slices split label is not configured.";
        }
        if (cfg.isRequireOwnerOnboarding() && profile.getGatewayKycStatus() != GatewayKycStatus.APPROVED) {
            return "Easebuzz merchant KYC onboarding status is " + profile.getGatewayKycStatus().name()
                    + ". Complete approval to unlock full payouts.";
        }
        return null;
    }

    private long resolveTotalPaise(RentInvoice invoice) {
        return invoice.getTotalAmountPaise() > 0 || invoice.getTotalAmount() == null
                ? invoice.getTotalAmountPaise()
                : MoneyUtils.toPaise(invoice.getTotalAmount());
    }

    private long resolvePaidPaise(RentInvoice invoice) {
        return invoice.getPaidAmountPaise() > 0 || invoice.getPaidAmount() == null
                ? invoice.getPaidAmountPaise()
                : MoneyUtils.toPaise(invoice.getPaidAmount());
    }

    public record NotificationSweepResult(int residentNotificationsSent, int ownerAlertsSent) {
    }
}
