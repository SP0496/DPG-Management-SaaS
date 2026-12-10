package com.pgmanagement.saas.modules.invoice.service;

import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.booking.event.BookingCheckedOutEvent;
import com.pgmanagement.saas.modules.booking.event.BookingCreatedEvent;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.booking.service.EffectiveRentResolver;
import com.pgmanagement.saas.modules.invoice.config.BillingAutomationProperties;
import com.pgmanagement.saas.modules.invoice.entity.BillingJobRun;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceItem;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceItemType;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import com.pgmanagement.saas.modules.invoice.repository.BillingJobRunRepository;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceItemRepository;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.notification.entity.NotificationType;
import com.pgmanagement.saas.modules.notification.service.NotificationService;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.GatewaySettlementStatus;
import com.pgmanagement.saas.modules.payment.entity.PaymentAuditLog;
import com.pgmanagement.saas.modules.payment.entity.PaymentOrder;
import com.pgmanagement.saas.modules.payment.gateway.PaymentGatewayProvider;
import com.pgmanagement.saas.modules.payment.repository.PaymentAuditLogRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentOrderRepository;
import com.pgmanagement.saas.modules.payment.service.GatewayPaymentService;
import com.pgmanagement.saas.modules.property.entity.Property;
import com.pgmanagement.saas.modules.property.repository.PropertyRepository;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

/**
 * Automates recurring monthly rent obligations, first-month/checkout proration,
 * startup catch-up after backend restarts, grace-period overdue transitions,
 * single-application late fees (with pending gateway order protection), and
 * background Easebuzz reconciliation.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RentAutomationService {

    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");
    private static final List<BookingStatus> BILLABLE_STATUSES =
            List.of(BookingStatus.ACTIVE, BookingStatus.NOTICE_GIVEN);

    private final BillingAutomationProperties properties;
    private final BookingRepository bookingRepository;
    private final PropertyRepository propertyRepository;
    private final OwnerProfileRepository ownerProfileRepository;
    private final InvoiceRepository invoiceRepository;
    private final InvoiceItemRepository invoiceItemRepository;
    private final PaymentOrderRepository paymentOrderRepository;
    private final PaymentAuditLogRepository paymentAuditLogRepository;
    private final PaymentGatewayProvider gatewayProvider;
    private final GatewayPaymentService gatewayPaymentService;
    private final EffectiveRentResolver effectiveRentResolver;
    private final RentBillingCalculator calculator;
    private final BillingJobRunRepository billingJobRunRepository;
    private final NotificationService notificationService;
    private final PlatformTransactionManager transactionManager;

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        if (!properties.isEnabled() || !properties.isRunOnStartup()) {
            return;
        }
        try {
            BillingJobRun run = runAutomatedBillingCycle("STARTUP", LocalDate.now(INDIA_ZONE));
            log.info("Startup rent catch-up complete: processed={}, created={}, skipped={}, overdue={}, lateFees={}",
                    run.getProcessedCount(), run.getCreatedCount(), run.getSkippedCount(),
                    run.getOverdueUpdatedCount(), run.getLateFeesAppliedCount());
        } catch (RuntimeException ex) {
            log.error("Startup automated rent catch-up failed", ex);
        }
    }

    @Scheduled(cron = "${app.billing.automation.daily-cron:0 15 0 * * *}", zone = "Asia/Kolkata")
    public void runDailyScheduledBilling() {
        if (!properties.isEnabled() || !properties.isSchedulerEnabled()) {
            return;
        }
        try {
            runAutomatedBillingCycle("SCHEDULED_DAILY", LocalDate.now(INDIA_ZONE));
        } catch (RuntimeException ex) {
            log.error("Daily automated billing scheduler failed", ex);
        }
    }

    @Scheduled(cron = "${app.billing.automation.reconcile-cron:0 */15 * * * *}", zone = "Asia/Kolkata")
    public void runScheduledGatewayReconciliation() {
        if (!properties.isEnabled() || !properties.isSchedulerEnabled()) {
            return;
        }
        try {
            int updated = gatewayPaymentService.reconcileAllNonTerminalOrders();
            if (updated > 0) {
                log.info("Scheduled Easebuzz reconciliation updated {} orders", updated);
            }
        } catch (RuntimeException ex) {
            log.error("Scheduled Easebuzz reconciliation failed", ex);
        }
    }

    @EventListener
    public void onBookingCreated(BookingCreatedEvent event) {
        if (!properties.isEnabled() || !properties.isCreateOnBooking() || event.bookingId() == null) {
            return;
        }
        LocalDate today = LocalDate.now(INDIA_ZONE);
        LocalDate currentMonth = today.withDayOfMonth(1);
        bookingRepository.findById(event.bookingId()).ifPresent(booking -> {
            if (booking.getStatus() == BookingStatus.CANCELLED || booking.getStatus() == BookingStatus.CHECKED_OUT) {
                return;
            }
            LocalDate checkInMonth = booking.getCheckInDate().withDayOfMonth(1);
            if (!checkInMonth.isAfter(currentMonth)) {
                ensureMonthlyObligationForBooking(booking.getId(), currentMonth);
            }
        });
    }

    @EventListener
    public void onBookingCheckedOut(BookingCheckedOutEvent event) {
        if (!properties.isEnabled() || !properties.isAutoSettleOnCheckout()
                || event.bookingId() == null || event.actualCheckOutDate() == null) {
            return;
        }
        handleCheckoutSettlement(event.bookingId(), event.actualCheckOutDate());
    }

    public BillingJobRun runAutomatedBillingCycle(String triggerSource, LocalDate asOfDate) {
        LocalDate effectiveDate = asOfDate != null ? asOfDate : LocalDate.now(INDIA_ZONE);
        LocalDate billingMonth = effectiveDate.withDayOfMonth(1);
        Instant startedAt = Instant.now();

        int processed = 0;
        int created = 0;
        int skipped = 0;
        int overdueUpdated = 0;
        int lateFeesApplied = 0;
        String status = "SUCCESS";
        String errorMessage = null;

        try {
            List<Booking> openBookings = bookingRepository.findAllByStatusIn(BILLABLE_STATUSES);
            for (Booking booking : openBookings) {
                processed++;
                try {
                    boolean createdNew = ensureMonthlyObligationForBooking(booking.getId(), billingMonth);
                    if (createdNew) {
                        created++;
                    } else {
                        skipped++;
                    }
                } catch (RuntimeException ex) {
                    skipped++;
                    log.warn("Failed generating automated obligation for booking={}: {}",
                            booking.getId(), ex.getMessage());
                }
            }

            OverdueEvaluationResult overdueResult = evaluateOverdueAndLateFees(effectiveDate);
            overdueUpdated = overdueResult.overdueCount();
            lateFeesApplied = overdueResult.lateFeeCount();
        } catch (RuntimeException ex) {
            status = "FAILED";
            errorMessage = ex.getMessage();
            throw ex;
        } finally {
            BillingJobRun run = BillingJobRun.builder()
                    .jobName("AUTOMATED_RENT_BILLING")
                    .triggerSource(triggerSource)
                    .billingMonth(billingMonth)
                    .processedCount(processed)
                    .createdCount(created)
                    .skippedCount(skipped)
                    .overdueUpdatedCount(overdueUpdated)
                    .lateFeesAppliedCount(lateFeesApplied)
                    .status(status)
                    .errorMessage(errorMessage)
                    .startedAt(startedAt)
                    .completedAt(Instant.now())
                    .build();
            try {
                TransactionTemplate tx = new TransactionTemplate(transactionManager);
                tx.executeWithoutResult(ignored -> billingJobRunRepository.save(run));
            } catch (RuntimeException logEx) {
                log.warn("Could not persist billing job audit run: {}", logEx.getMessage());
            }
        }

        return BillingJobRun.builder()
                .jobName("AUTOMATED_RENT_BILLING")
                .triggerSource(triggerSource)
                .billingMonth(billingMonth)
                .processedCount(processed)
                .createdCount(created)
                .skippedCount(skipped)
                .overdueUpdatedCount(overdueUpdated)
                .lateFeesAppliedCount(lateFeesApplied)
                .status(status)
                .startedAt(startedAt)
                .completedAt(Instant.now())
                .build();
    }

    public boolean ensureMonthlyObligationForBooking(UUID bookingId, LocalDate billingMonth) {
        LocalDate normalizedMonth = billingMonth.withDayOfMonth(1);
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        try {
            Boolean result = tx.execute(status -> {
                Optional<Booking> bookingOpt = bookingRepository.findById(bookingId);
                if (bookingOpt.isEmpty()) {
                    return false;
                }
                Booking booking = bookingOpt.get();
                if (booking.getStatus() == BookingStatus.CANCELLED || booking.getStatus() == BookingStatus.CHECKED_OUT) {
                    return false;
                }
                if (invoiceRepository.existsByBookingIdAndBillingMonthAndStatusNot(
                        booking.getId(), normalizedMonth, InvoiceStatus.CANCELLED)) {
                    return false;
                }

                Property property = propertyRepository.findById(booking.getPropertyId()).orElse(null);
                if (property == null) {
                    return false;
                }
                OwnerProfile ownerProfile = ownerProfileRepository.findByUserId(booking.getOwnerId()).orElse(null);
                long agreedRentPaise = effectiveRentResolver.resolveEffectiveAgreedRentPaise(booking, normalizedMonth);

                RentBillingCalculator.BillingCalculation calc = calculator.calculateForMonth(
                        booking, property, ownerProfile, agreedRentPaise, normalizedMonth);
                if (!calc.billable() || calc.totalAmountPaise() <= 0) {
                    return false;
                }

                persistNewAutomatedInvoice(booking, calc, "Automated monthly rent obligation");
                return true;
            });
            return Boolean.TRUE.equals(result);
        } catch (DataIntegrityViolationException dup) {
            log.debug("Idempotent skip for booking={} month={}: active obligation already exists",
                    bookingId, normalizedMonth);
            return false;
        }
    }

    public void handleCheckoutSettlement(UUID bookingId, LocalDate actualCheckOutDate) {
        LocalDate checkOutMonth = actualCheckOutDate.withDayOfMonth(1);
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.executeWithoutResult(status -> {
            Booking booking = bookingRepository.findById(bookingId).orElse(null);
            if (booking == null || booking.getStatus() == BookingStatus.CANCELLED) {
                return;
            }
            if (booking.getCheckInDate() == null || actualCheckOutDate.isBefore(booking.getCheckInDate())) {
                return;
            }
            Property property = propertyRepository.findById(booking.getPropertyId()).orElse(null);
            if (property == null) {
                return;
            }
            OwnerProfile ownerProfile = ownerProfileRepository.findByUserId(booking.getOwnerId()).orElse(null);
            long agreedRentPaise = effectiveRentResolver.resolveEffectiveAgreedRentPaise(booking, checkOutMonth);
            RentBillingCalculator.BillingCalculation calc = calculator.calculateForMonth(
                    booking, property, ownerProfile, agreedRentPaise, checkOutMonth);
            if (!calc.billable() || calc.totalAmountPaise() <= 0) {
                return;
            }

            Optional<RentInvoice> existingOpt = invoiceRepository.findByBookingIdAndBillingMonthAndStatusNot(
                    booking.getId(), checkOutMonth, InvoiceStatus.CANCELLED);

            if (existingOpt.isEmpty()) {
                persistNewAutomatedInvoice(booking, calc, "Automated final checkout prorated rent");
                return;
            }

            RentInvoice locked = invoiceRepository.findByIdForUpdate(existingOpt.get().getId()).orElse(null);
            if (locked == null) {
                return;
            }
            // Safeguard: NEVER alter paid or partially-paid historical records
            if (locked.getStatus() == InvoiceStatus.PAID
                    || locked.getStatus() == InvoiceStatus.PARTIALLY_PAID
                    || locked.getPaidAmountPaise() > 0
                    || (locked.getPaidAmount() != null && locked.getPaidAmount().signum() > 0)) {
                return;
            }

            if (calc.baseRentPaise() == locked.getBaseRentPaise()
                    && calc.periodEnd().equals(locked.getBillingPeriodEnd())) {
                return;
            }

            boolean ordersSafe = cancelStaleOpenOrdersBeforeAmountChange(
                    locked, "Cancelled automatically due to final checkout rent proration");
            if (!ordersSafe) {
                return;
            }

            long nextTaxPaise = calculator.calculateTaxPaise(
                    property, ownerProfile, calc.baseRentPaise() + locked.getAdditionalChargesPaise());
            long nextTotalPaise = Math.max(0L, calc.baseRentPaise()
                    + locked.getAdditionalChargesPaise()
                    + locked.getPenaltyFeePaise()
                    + nextTaxPaise
                    - locked.getDiscountAmountPaise());

            locked.setBillingPeriodStart(calc.periodStart());
            locked.setBillingPeriodEnd(calc.periodEnd());
            locked.setProrated(calc.prorated());
            locked.setOccupiedDays(calc.occupiedDays());
            locked.setTotalMonthDays(calc.totalMonthDays());
            locked.setBaseRentPaise(calc.baseRentPaise());
            locked.setBaseRent(MoneyUtils.toRupees(calc.baseRentPaise()));
            locked.setTaxAmountPaise(nextTaxPaise);
            locked.setTotalAmountPaise(nextTotalPaise);
            locked.setTotalAmount(MoneyUtils.toRupees(nextTotalPaise));
            locked.setNotes("Adjusted automatically for checkout on " + actualCheckOutDate);
            invoiceRepository.save(locked);

            syncLineItemsOnCheckoutAdjustment(locked, calc.baseLineDescription(), calc.baseRentPaise(),
                    nextTaxPaise, property.getGstRateBps());
        });
    }

    public OverdueEvaluationResult evaluateOverdueAndLateFees(LocalDate asOfDate) {
        LocalDate today = asOfDate != null ? asOfDate : LocalDate.now(INDIA_ZONE);
        List<RentInvoice> openInvoices = invoiceRepository.findAllByStatusIn(
                List.of(InvoiceStatus.ISSUED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE));

        int overdueCount = 0;
        int lateFeeCount = 0;
        TransactionTemplate tx = new TransactionTemplate(transactionManager);

        for (RentInvoice candidate : openInvoices) {
            OverdueEvaluationResult single = tx.execute(status -> {
                RentInvoice invoice = invoiceRepository.findByIdForUpdate(candidate.getId()).orElse(null);
                if (invoice == null
                        || invoice.getStatus() == InvoiceStatus.PAID
                        || invoice.getStatus() == InvoiceStatus.CANCELLED) {
                    return new OverdueEvaluationResult(0, 0);
                }
                Property property = propertyRepository.findById(invoice.getPropertyId()).orElse(null);
                int graceDays = property != null ? Math.max(0, property.getGracePeriodDays()) : 0;
                if (invoice.getDueDate() == null || !invoice.getDueDate().plusDays(graceDays).isBefore(today)) {
                    return new OverdueEvaluationResult(0, 0);
                }

                int transitionedOverdue = 0;
                if (invoice.getStatus() == InvoiceStatus.ISSUED || invoice.getStatus() == InvoiceStatus.PARTIALLY_PAID) {
                    invoice.setStatus(InvoiceStatus.OVERDUE);
                    transitionedOverdue = 1;
                }

                int appliedLateFee = 0;
                long outstandingBeforeFee = Math.max(0L, resolveTotalPaise(invoice) - resolvePaidPaise(invoice));
                if (property != null
                        && property.isAutoLateFeeEnabled()
                        && property.getLateFeeAmount() != null
                        && property.getLateFeeAmount().signum() > 0
                        && invoice.getLateFeeAppliedAt() == null
                        && invoice.getPenaltyFeePaise() == 0L
                        && outstandingBeforeFee > 0L) {
                    boolean ordersSafe = cancelStaleOpenOrdersBeforeAmountChange(
                            invoice, "Cancelled automatically due to overdue late fee application");
                    if (ordersSafe) {
                        long lateFeePaise = MoneyUtils.toPaise(property.getLateFeeAmount());
                        long nextTotalPaise = resolveTotalPaise(invoice) + lateFeePaise;
                        invoice.setPenaltyFeePaise(lateFeePaise);
                        invoice.setPenaltyFee(MoneyUtils.toRupees(lateFeePaise));
                        invoice.setTotalAmountPaise(nextTotalPaise);
                        invoice.setTotalAmount(MoneyUtils.toRupees(nextTotalPaise));
                        invoice.setLateFeeAppliedAt(Instant.now());

                        invoiceItemRepository.save(InvoiceItem.builder()
                                .invoiceId(invoice.getId())
                                .ownerId(invoice.getOwnerId())
                                .itemType(InvoiceItemType.PENALTY)
                                .description("Late Payment Fee (Auto-applied after grace period)")
                                .amountPaise(lateFeePaise)
                                .build());
                        appliedLateFee = 1;
                    }
                }

                if (transitionedOverdue > 0 || appliedLateFee > 0) {
                    RentInvoice saved = invoiceRepository.save(invoice);
                    if (transitionedOverdue > 0
                            && notificationService.getEffectivePreference(saved.getResidentId(), Role.RESIDENT)
                                    .isOverdueRemindersEnabled()) {
                        notificationService.sendDeduplicatedNotification(
                                "RESIDENT:OVERDUE:" + saved.getId(),
                                saved.getResidentId(),
                                saved.getOwnerId(),
                                saved.getId(),
                                null,
                                "Rent Invoice Overdue",
                                "Rent obligation " + saved.getInvoiceNumber() + " ("
                                        + MoneyUtils.formatInrFromPaise(
                                                Math.max(0L, saved.getTotalAmountPaise() - saved.getPaidAmountPaise()))
                                        + ") is overdue. Please pay via StayLedger.",
                                NotificationType.INVOICE,
                                saved.getId(),
                                "RENT_OVERDUE",
                                null
                        );
                    }
                }
                return new OverdueEvaluationResult(transitionedOverdue, appliedLateFee);
            });
            if (single != null) {
                overdueCount += single.overdueCount();
                lateFeeCount += single.lateFeeCount();
            }
        }
        return new OverdueEvaluationResult(overdueCount, lateFeeCount);
    }

    private void persistNewAutomatedInvoice(
            Booking booking, RentBillingCalculator.BillingCalculation calc, String notes) {
        String invoiceNumber = "INV-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        RentInvoice saved = invoiceRepository.save(RentInvoice.builder()
                .ownerId(booking.getOwnerId())
                .propertyId(booking.getPropertyId())
                .residentId(booking.getResidentId())
                .bookingId(booking.getId())
                .assignmentId(booking.getId())
                .invoiceNumber(invoiceNumber)
                .billingMonth(calc.billingMonth())
                .billingPeriodStart(calc.periodStart())
                .billingPeriodEnd(calc.periodEnd())
                .baseRent(MoneyUtils.toRupees(calc.baseRentPaise()))
                .utilityCharges(BigDecimal.ZERO)
                .penaltyFee(BigDecimal.ZERO)
                .totalAmount(MoneyUtils.toRupees(calc.totalAmountPaise()))
                .paidAmount(BigDecimal.ZERO)
                .baseRentPaise(calc.baseRentPaise())
                .additionalChargesPaise(0L)
                .penaltyFeePaise(0L)
                .taxAmountPaise(calc.taxAmountPaise())
                .discountAmountPaise(0L)
                .totalAmountPaise(calc.totalAmountPaise())
                .paidAmountPaise(0L)
                .activeBillingKey(InvoiceService.buildActiveBillingKey(booking.getId(), calc.billingMonth()))
                .prorated(calc.prorated())
                .occupiedDays(calc.occupiedDays())
                .totalMonthDays(calc.totalMonthDays())
                .currency("INR")
                .status(InvoiceStatus.ISSUED)
                .dueDate(calc.dueDate())
                .notes(notes)
                .build());

        List<InvoiceItem> items = new ArrayList<>();
        if (calc.baseRentPaise() > 0) {
            items.add(InvoiceItem.builder()
                    .invoiceId(saved.getId())
                    .ownerId(booking.getOwnerId())
                    .itemType(InvoiceItemType.BASE_RENT)
                    .description(calc.baseLineDescription())
                    .amountPaise(calc.baseRentPaise())
                    .build());
        }
        if (calc.taxAmountPaise() > 0) {
            items.add(InvoiceItem.builder()
                    .invoiceId(saved.getId())
                    .ownerId(booking.getOwnerId())
                    .itemType(InvoiceItemType.TAX)
                    .description("Applicable GST")
                    .amountPaise(calc.taxAmountPaise())
                    .build());
        }
        if (!items.isEmpty()) {
            invoiceItemRepository.saveAll(items);
        }

        if (notificationService.getEffectivePreference(saved.getResidentId(), Role.RESIDENT)
                .isDueRemindersEnabled()) {
            notificationService.sendDeduplicatedNotification(
                    "RESIDENT:INVOICE_ISSUED:" + saved.getId(),
                    saved.getResidentId(),
                    saved.getOwnerId(),
                    saved.getId(),
                    null,
                    "Rent Due Notice",
                    "Rent of " + MoneyUtils.formatInrFromPaise(saved.getTotalAmountPaise())
                            + " for " + saved.getBillingPeriodStart() + " to " + saved.getBillingPeriodEnd()
                            + " is due on " + saved.getDueDate() + ".",
                    NotificationType.INVOICE,
                    saved.getId(),
                    "RENT_ISSUED",
                    null
            );
        }
    }

    private void syncLineItemsOnCheckoutAdjustment(
            RentInvoice invoice, String baseDesc, long baseRentPaise, long taxPaise, int gstRateBps) {
        List<InvoiceItem> existingItems = invoiceItemRepository.findAllByInvoiceIdOrderByCreatedAtAsc(invoice.getId());
        boolean updatedBase = false;
        boolean updatedTax = false;
        for (InvoiceItem item : existingItems) {
            if (item.getItemType() == InvoiceItemType.BASE_RENT && !updatedBase) {
                item.setDescription(baseDesc);
                item.setAmountPaise(baseRentPaise);
                invoiceItemRepository.save(item);
                updatedBase = true;
            } else if (item.getItemType() == InvoiceItemType.TAX && !updatedTax) {
                item.setDescription(gstRateBps > 0 ? ("Applicable GST (" + (gstRateBps / 100.0) + "%)") : "Applicable GST");
                item.setAmountPaise(taxPaise);
                invoiceItemRepository.save(item);
                updatedTax = true;
            }
        }
        if (!updatedBase && baseRentPaise > 0) {
            invoiceItemRepository.save(InvoiceItem.builder()
                    .invoiceId(invoice.getId())
                    .ownerId(invoice.getOwnerId())
                    .itemType(InvoiceItemType.BASE_RENT)
                    .description(baseDesc)
                    .amountPaise(baseRentPaise)
                    .build());
        }
        if (!updatedTax && taxPaise > 0) {
            invoiceItemRepository.save(InvoiceItem.builder()
                    .invoiceId(invoice.getId())
                    .ownerId(invoice.getOwnerId())
                    .itemType(InvoiceItemType.TAX)
                    .description("Applicable GST")
                    .amountPaise(taxPaise)
                    .build());
        }
    }

    /**
     * Prevents an in-flight or outdated Easebuzz order from charging an obsolete amount
     * when automated late fees or checkout proration adjust an unpaid invoice.
     */
    private boolean cancelStaleOpenOrdersBeforeAmountChange(RentInvoice invoice, String reason) {
        List<PaymentOrder> openOrders = paymentOrderRepository.findAllByInvoiceIdAndStatusIn(
                invoice.getId(),
                EnumSet.of(GatewayPaymentStatus.CREATED, GatewayPaymentStatus.PENDING, GatewayPaymentStatus.PROCESSING));
        if (openOrders.isEmpty()) {
            return true;
        }
        for (PaymentOrder openOrder : openOrders) {
            if (openOrder.getStatus() == GatewayPaymentStatus.PROCESSING) {
                log.info("Skipping amount mutation on invoice={} while order={} is PROCESSING",
                        invoice.getId(), openOrder.getMerchantTxnId());
                return false;
            }
            if (gatewayProvider.isConfigured() && openOrder.getProviderAccessKey() != null) {
                try {
                    PaymentGatewayProvider.GatewayTransactionResult remote =
                            gatewayProvider.retrieveTransaction(openOrder.getMerchantTxnId());
                    if (remote.found() && remote.mappedStatus() == GatewayPaymentStatus.SUCCESS) {
                        log.info("Skipping late fee/mutation on invoice={} because gateway order={} already succeeded",
                                invoice.getId(), openOrder.getMerchantTxnId());
                        return false;
                    }
                } catch (RuntimeException ex) {
                    log.debug("Gateway pre-check skipped for txn={}: {}", openOrder.getMerchantTxnId(), ex.getMessage());
                }
            }
        }

        for (PaymentOrder openOrder : openOrders) {
            String prev = openOrder.getStatus().name();
            openOrder.setStatus(GatewayPaymentStatus.CANCELLED);
            openOrder.setSettlementStatus(GatewaySettlementStatus.NOT_APPLICABLE);
            openOrder.setFailureReason(reason);
            paymentOrderRepository.save(openOrder);
            paymentAuditLogRepository.save(PaymentAuditLog.builder()
                    .paymentOrderId(openOrder.getId())
                    .invoiceId(invoice.getId())
                    .ownerId(invoice.getOwnerId())
                    .residentId(invoice.getResidentId())
                    .actorUserId(invoice.getOwnerId())
                    .actorRole(Role.OWNER.name())
                    .action("GATEWAY_ORDER_CANCELLED_BY_BILLING_UPDATE")
                    .previousStatus(prev)
                    .newStatus(GatewayPaymentStatus.CANCELLED.name())
                    .details(reason + " (oldAmountPaise=" + openOrder.getAmountPaise() + ")")
                    .build());
        }
        return true;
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

    public record OverdueEvaluationResult(int overdueCount, int lateFeeCount) {
    }
}
