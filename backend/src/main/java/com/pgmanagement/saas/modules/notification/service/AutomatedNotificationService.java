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
import com.pgmanagement.saas.modules.payment.entity.Payment;
import com.pgmanagement.saas.modules.payment.entity.PaymentOrder;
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

    private final BillingAutomationProperties automationProperties;
    private final NotificationService notificationService;
    private final InvoiceRepository invoiceRepository;
    private final PropertyRepository propertyRepository;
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

    @Transactional
    public NotificationSweepResult runAutomatedNotificationSweep(LocalDate asOfDate, Instant now) {
        return new NotificationSweepResult(runDueAndOverdueReminders(asOfDate), 0);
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
