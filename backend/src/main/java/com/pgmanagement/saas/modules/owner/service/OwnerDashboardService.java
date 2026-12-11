package com.pgmanagement.saas.modules.owner.service;

import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.complaint.entity.Complaint;
import com.pgmanagement.saas.modules.complaint.entity.ComplaintStatus;
import com.pgmanagement.saas.modules.complaint.repository.ComplaintRepository;
import com.pgmanagement.saas.modules.invoice.entity.BillingJobRun;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import com.pgmanagement.saas.modules.invoice.repository.BillingJobRunRepository;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.notification.service.AutomatedNotificationService;
import com.pgmanagement.saas.modules.owner.dto.response.OwnerDashboardResponse;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentDocumentResponse;
import com.pgmanagement.saas.modules.payment.entity.DocumentType;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.Payment;
import com.pgmanagement.saas.modules.payment.entity.PaymentDocument;
import com.pgmanagement.saas.modules.payment.entity.PaymentOrder;
import com.pgmanagement.saas.modules.payment.entity.PaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.PaymentSubmissionStatus;
import com.pgmanagement.saas.modules.payment.repository.PaymentDocumentRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentOrderRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentSubmissionRepository;
import com.pgmanagement.saas.modules.property.entity.Property;
import com.pgmanagement.saas.modules.property.repository.PropertyRepository;
import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.resident.repository.ResidentInvitationRepository;
import com.pgmanagement.saas.modules.resident.repository.ResidentProfileRepository;
import com.pgmanagement.saas.modules.room.entity.Bed;
import com.pgmanagement.saas.modules.room.entity.BedStatus;
import com.pgmanagement.saas.modules.room.entity.Room;
import com.pgmanagement.saas.modules.room.repository.BedRepository;
import com.pgmanagement.saas.modules.room.repository.RoomRepository;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class OwnerDashboardService {

    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");
    private static final long PROLONGED_PENDING_MINUTES = 30L;

    private final PropertyRepository propertyRepository;
    private final RoomRepository roomRepository;
    private final BedRepository bedRepository;
    private final ResidentProfileRepository residentProfileRepository;
    private final ResidentInvitationRepository invitationRepository;
    private final BookingRepository bookingRepository;
    private final InvoiceRepository invoiceRepository;
    private final BillingJobRunRepository billingJobRunRepository;
    private final PaymentRepository paymentRepository;
    private final PaymentOrderRepository paymentOrderRepository;
    private final PaymentDocumentRepository paymentDocumentRepository;
    private final PaymentSubmissionRepository paymentSubmissionRepository;
    private final ComplaintRepository complaintRepository;
    private final OwnerProfileRepository ownerProfileRepository;
    private final UserRepository userRepository;
    private final AutomatedNotificationService automatedNotificationService;

    @Transactional(readOnly = true)
    public OwnerDashboardResponse getDashboardStats(UUID ownerId) {
        return getDashboardStats(ownerId, null);
    }

    @Transactional(readOnly = true)
    public OwnerDashboardResponse getDashboardStats(UUID ownerId, UUID propertyId) {
        List<Property> properties = propertyId == null
                ? propertyRepository.findAllByOwnerIdAndActiveTrue(ownerId)
                : List.of(propertyRepository.findByIdAndOwnerId(propertyId, ownerId)
                        .filter(Property::isActive)
                        .orElseThrow(() -> new com.pgmanagement.saas.shared.exception.ResourceNotFoundException(
                                "Property not found for this owner")));
        Map<UUID, Property> propertyMap = properties.stream()
                .collect(Collectors.toMap(Property::getId, Function.identity()));

        List<Room> rooms = roomRepository.findAllByOwnerIdAndActiveTrue(ownerId).stream()
                .filter(room -> propertyId == null || propertyId.equals(room.getPropertyId())).toList();
        long totalRooms = rooms.size();
        Map<UUID, Room> roomMap = rooms.stream()
                .collect(Collectors.toMap(Room::getId, Function.identity()));

        List<Bed> beds = bedRepository.findAllByOwnerId(ownerId).stream()
                .filter(bed -> propertyId == null || roomMap.containsKey(bed.getRoomId())).toList();
        long totalBeds = beds.size();
        long occupiedBeds = beds.stream().filter(b -> b.getStatus() == BedStatus.OCCUPIED).count();
        long vacantBeds = beds.stream().filter(b -> b.getStatus() == BedStatus.VACANT).count();
        long maintenanceBeds = beds.stream()
                .filter(b -> b.getStatus() == BedStatus.MAINTENANCE || b.getStatus() == BedStatus.RESERVED)
                .count();
        double occupancyPct = totalBeds == 0 ? 0.0 : Math.round((occupiedBeds * 1000.0) / totalBeds) / 10.0;

        List<Booking> bookings = bookingRepository.findAllByOwnerId(ownerId).stream()
                .filter(booking -> propertyId == null || propertyId.equals(booking.getPropertyId())).toList();
        Set<UUID> scopedResidents = bookings.stream()
                .filter(booking -> booking.getStatus() == BookingStatus.ACTIVE
                        || booking.getStatus() == BookingStatus.NOTICE_GIVEN)
                .map(Booking::getResidentId).collect(Collectors.toSet());
        List<ResidentProfile> residents = residentProfileRepository.findAllByOwnerId(ownerId).stream()
                .filter(resident -> propertyId == null || scopedResidents.contains(resident.getUserId())).toList();
        long totalResidents = residents.size();
        long pendingKycCount = residents.stream().filter(r -> !r.isKycVerified()).count();

        Map<UUID, Booking> bookingMap = bookings.stream()
                .collect(Collectors.toMap(Booking::getId, Function.identity()));
        long activeBookings = bookings.stream().filter(b -> b.getStatus() == BookingStatus.ACTIVE).count();
        long noticeGivenCount = bookings.stream().filter(b -> b.getStatus() == BookingStatus.NOTICE_GIVEN).count();

        List<Complaint> complaints = complaintRepository.findAllByOwnerIdOrderByCreatedAtDesc(ownerId).stream()
                .filter(complaint -> propertyId == null || propertyId.equals(complaint.getPropertyId())).toList();
        long openComplaints = complaints.stream().filter(c -> c.getStatus() == ComplaintStatus.OPEN).count();
        long inProgressComplaints = complaints.stream().filter(c -> c.getStatus() == ComplaintStatus.IN_PROGRESS).count();

        LocalDate today = LocalDate.now(INDIA_ZONE);
        Instant now = Instant.now();
        Instant monthStart = today.withDayOfMonth(1).atStartOfDay(INDIA_ZONE).toInstant();

        List<RentInvoice> invoices = invoiceRepository.findAllByOwnerIdOrderByDueDateDesc(ownerId).stream()
                .filter(invoice -> propertyId == null || propertyId.equals(invoice.getPropertyId())).toList();
        Map<UUID, RentInvoice> invoiceMap = invoices.stream()
                .collect(Collectors.toMap(RentInvoice::getId, Function.identity()));
        List<Payment> allPayments = paymentRepository.findAllByOwnerIdOrderByCreatedAtDesc(ownerId).stream()
                .filter(payment -> propertyId == null || invoiceMap.containsKey(payment.getInvoiceId())).toList();
        BigDecimal collectedThisMonth = allPayments.stream()
                .filter(p -> p.getStatus() == PaymentStatus.COMPLETED)
                .filter(p -> {
                    Instant ts = p.getPaidAt() != null ? p.getPaidAt() : p.getCreatedAt();
                    return ts != null && !ts.isBefore(monthStart);
                })
                .map(Payment::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        long successfulPaymentsCount = allPayments.stream()
                .filter(p -> p.getStatus() == PaymentStatus.COMPLETED)
                .count();


        Map<UUID, User> residentUserMap = new HashMap<>();
        Set<UUID> residentIds = invoices.stream().map(RentInvoice::getResidentId).collect(Collectors.toSet());
        allPayments.forEach(p -> residentIds.add(p.getResidentId()));
        if (!residentIds.isEmpty()) {
            userRepository.findAllById(residentIds).forEach(u -> residentUserMap.put(u.getId(), u));
        }

        BigDecimal pendingRentTotal = BigDecimal.ZERO;
        BigDecimal overdueRentTotal = BigDecimal.ZERO;
        long overdueInvoicesCount = 0;
        List<OwnerDashboardResponse.UpcomingDueSummary> upcomingDueDates = new ArrayList<>();

        for (RentInvoice invoice : invoices) {
            if (invoice.getStatus() == InvoiceStatus.CANCELLED || invoice.getStatus() == InvoiceStatus.PAID) {
                continue;
            }
            BigDecimal balance = invoice.getTotalAmount().subtract(invoice.getPaidAmount());
            if (balance.compareTo(BigDecimal.ZERO) <= 0) {
                continue;
            }
            pendingRentTotal = pendingRentTotal.add(balance);
            Property prop = propertyMap.get(invoice.getPropertyId());
            int graceDays = prop != null ? prop.getGracePeriodDays() : 0;
            boolean isOverdue = invoice.getStatus() == InvoiceStatus.OVERDUE
                    || invoice.getDueDate().plusDays(graceDays).isBefore(today);
            if (isOverdue) {
                overdueInvoicesCount++;
                overdueRentTotal = overdueRentTotal.add(balance);
            } else if (!invoice.getDueDate().isBefore(today)) {
                Booking b = bookingMap.get(invoice.getBookingId());
                Room rm = b != null ? roomMap.get(b.getRoomId()) : null;
                User resUser = residentUserMap.get(invoice.getResidentId());
                upcomingDueDates.add(OwnerDashboardResponse.UpcomingDueSummary.builder()
                        .invoiceId(invoice.getId())
                        .invoiceNumber(invoice.getInvoiceNumber())
                        .residentId(invoice.getResidentId())
                        .residentName(resUser != null ? resUser.getFullName() : "Resident")
                        .propertyName(prop != null ? prop.getName() : "PG Property")
                        .roomNumber(rm != null ? rm.getRoomNumber() : "-")
                        .dueDate(invoice.getDueDate())
                        .amountDue(balance)
                        .status(invoice.getDueDate().equals(today) ? "DUE" : "UPCOMING")
                        .build());
            }
        }
        upcomingDueDates.sort(Comparator.comparing(OwnerDashboardResponse.UpcomingDueSummary::getDueDate));

        long pendingInvitationsCount = propertyId == null
                ? invitationRepository.countByOwnerIdAndStatus(ownerId, InvitationStatus.PENDING)
                : invitationRepository.countByOwnerIdAndPropertyIdAndStatus(ownerId, propertyId, InvitationStatus.PENDING);

        BigDecimal expectedMonthlyRent = bookings.stream()
                .filter(b -> b.getStatus() == BookingStatus.ACTIVE || b.getStatus() == BookingStatus.NOTICE_GIVEN)
                .map(Booking::getAgreedMonthlyRent)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Set<UUID> pendingResidents = invoices.stream()
                .filter(i -> i.getStatus() == InvoiceStatus.ISSUED
                        || i.getStatus() == InvoiceStatus.PARTIALLY_PAID
                        || i.getStatus() == InvoiceStatus.OVERDUE)
                .filter(i -> i.getTotalAmount().subtract(i.getPaidAmount()).compareTo(BigDecimal.ZERO) > 0)
                .map(RentInvoice::getResidentId)
                .collect(Collectors.toSet());

        Set<UUID> paidResidents = invoices.stream()
                .filter(i -> i.getStatus() == InvoiceStatus.PAID)
                .filter(i -> i.getBillingMonth() != null
                        && i.getBillingMonth().getYear() == today.getYear()
                        && i.getBillingMonth().getMonthValue() == today.getMonthValue())
                .map(RentInvoice::getResidentId)
                .filter(rid -> !pendingResidents.contains(rid))
                .collect(Collectors.toSet());

        long pendingVerificationCount = propertyId == null
                ? paymentSubmissionRepository.countByOwnerIdAndStatus(ownerId, PaymentSubmissionStatus.PENDING_VERIFICATION)
                : paymentSubmissionRepository.countByOwnerIdAndPropertyIdAndStatus(
                        ownerId, propertyId, PaymentSubmissionStatus.PENDING_VERIFICATION);

        List<PaymentOrder> gatewayOrders = paymentOrderRepository.findAllByOwnerIdOrderByCreatedAtDesc(ownerId).stream()
                .filter(order -> propertyId == null || propertyId.equals(order.getPropertyId())).toList();
        Instant prolongedCutoff = now.minus(PROLONGED_PENDING_MINUTES, ChronoUnit.MINUTES);

        long failedPaymentsCount = gatewayOrders.stream()
                .filter(o -> o.getStatus() == GatewayPaymentStatus.FAILED)
                .count();
        long prolongedPendingPaymentsCount = gatewayOrders.stream()
                .filter(o -> (o.getStatus() == GatewayPaymentStatus.PENDING
                        || o.getStatus() == GatewayPaymentStatus.PROCESSING)
                        && o.getCreatedAt() != null
                        && !o.getCreatedAt().isAfter(prolongedCutoff))
                .count();

        List<PaymentDocument> docs = paymentDocumentRepository.findAllByOwnerIdOrderByGeneratedAtDesc(ownerId).stream()
                .filter(document -> propertyId == null || propertyId.equals(document.getPropertyId())).toList();
        long generatedInvoiceDocsCount = docs.stream()
                .filter(d -> d.getDocumentType() == DocumentType.INVOICE_PDF)
                .count();
        long generatedReceiptDocsCount = docs.stream()
                .filter(d -> d.getDocumentType() == DocumentType.RECEIPT_PDF)
                .count();
        List<PaymentDocumentResponse> recentDocuments = docs.stream()
                .limit(10)
                .map(d -> {
                    String prefix = d.getDocumentType() == DocumentType.INVOICE_PDF
                            ? "GrihaSutra_Invoice_" : "GrihaSutra_Receipt_";
                    String safeNum = d.getDocumentNumber().replaceAll("[^a-zA-Z0-9._-]", "_");
                    return PaymentDocumentResponse.from(d, prefix + safeNum + ".pdf");
                })
                .toList();

        List<OwnerDashboardResponse.RecentPaymentActivityItem> recentPayments = allPayments.stream()
                .limit(10)
                .map(p -> {
                    RentInvoice inv = invoiceMap.get(p.getInvoiceId());
                    Property prop = inv != null ? propertyMap.get(inv.getPropertyId()) : null;
                    Booking b = inv != null ? bookingMap.get(inv.getBookingId()) : null;
                    Room rm = b != null ? roomMap.get(b.getRoomId()) : null;
                    User res = residentUserMap.get(p.getResidentId());
                    return OwnerDashboardResponse.RecentPaymentActivityItem.builder()
                            .paymentId(p.getId())
                            .orderId(p.getGatewayOrderId())
                            .invoiceId(p.getInvoiceId())
                            .invoiceNumber(inv != null ? inv.getInvoiceNumber() : "-")
                            .residentId(p.getResidentId())
                            .residentName(res != null ? res.getFullName() : "Resident")
                            .propertyName(prop != null ? prop.getName() : "PG Property")
                            .roomNumber(rm != null ? rm.getRoomNumber() : "-")
                            .amount(p.getAmount())
                            .paymentMethod(p.getPaymentMethod() != null ? p.getPaymentMethod().name() : "-")
                            .status(p.getStatus() != null ? p.getStatus().name() : "-")
                            .settlementStatus(p.getSettlementStatus())
                            .referenceNumber(p.getReferenceNumber())
                            .timestamp(p.getPaidAt() != null ? p.getPaidAt() : p.getCreatedAt())
                            .build();
                })
                .toList();

        List<OwnerDashboardResponse.OwnerGatewayExceptionItem> gatewayExceptions = new ArrayList<>();
        OwnerProfile ownerProfile = ownerProfileRepository.findByUserId(ownerId).orElse(null);
        if (activeBookings > 0 || noticeGivenCount > 0) {
            String onboardingIssue = automatedNotificationService.detectOnboardingIssue(ownerProfile);
            if (onboardingIssue != null) {
                gatewayExceptions.add(OwnerDashboardResponse.OwnerGatewayExceptionItem.builder()
                        .exceptionType("ONBOARDING_INCOMPLETE")
                        .severity("WARNING")
                        .title("Easebuzz Onboarding Incomplete")
                        .description(onboardingIssue)
                        .detectedAt(now)
                        .build());
            }
        }
        for (PaymentOrder ord : gatewayOrders) {
            if (ord.getStatus() == GatewayPaymentStatus.FAILED) {
                User res = residentUserMap.get(ord.getResidentId());
                gatewayExceptions.add(OwnerDashboardResponse.OwnerGatewayExceptionItem.builder()
                        .exceptionType("PAYMENT_FAILED")
                        .severity("HIGH")
                        .title("Payment Failed (" + MoneyUtils.formatInrFromPaise(ord.getAmountPaise()) + ")")
                        .description((res != null ? res.getFullName() : "Resident")
                                + " • Ref: " + ord.getMerchantTxnId()
                                + (ord.getFailureReason() != null ? " — " + ord.getFailureReason() : ""))
                        .orderId(ord.getId())
                        .invoiceId(ord.getInvoiceId())
                        .residentId(ord.getResidentId())
                        .detectedAt(ord.getUpdatedAt() != null ? ord.getUpdatedAt() : ord.getCreatedAt())
                        .build());
            } else if ((ord.getStatus() == GatewayPaymentStatus.PENDING
                    || ord.getStatus() == GatewayPaymentStatus.PROCESSING)
                    && ord.getCreatedAt() != null
                    && !ord.getCreatedAt().isAfter(prolongedCutoff)) {
                User res = residentUserMap.get(ord.getResidentId());
                gatewayExceptions.add(OwnerDashboardResponse.OwnerGatewayExceptionItem.builder()
                        .exceptionType("PROLONGED_PENDING")
                        .severity("HIGH")
                        .title("Payment Stuck in " + ord.getStatus().name() + " (>30m)")
                        .description((res != null ? res.getFullName() : "Resident")
                                + " • " + MoneyUtils.formatInrFromPaise(ord.getAmountPaise())
                                + " • Ref: " + ord.getMerchantTxnId())
                        .orderId(ord.getId())
                        .invoiceId(ord.getInvoiceId())
                        .residentId(ord.getResidentId())
                        .detectedAt(ord.getCreatedAt())
                        .build());
            }
        }

        OwnerDashboardResponse.AutomatedBillingStatus automatedBillingStatus = buildAutomatedBillingStatus(invoices, now);

        return OwnerDashboardResponse.builder()
                .totalProperties(properties.size())
                .totalRooms(totalRooms)
                .totalBeds(totalBeds)
                .occupiedBeds(occupiedBeds)
                .vacantBeds(vacantBeds)
                .maintenanceBeds(maintenanceBeds)
                .occupancyPercentage(occupancyPct)
                .totalResidents(totalResidents)
                .activeBookings(activeBookings)
                .noticeGivenCount(noticeGivenCount)
                .pendingKycCount(pendingKycCount)
                .openComplaintsCount(openComplaints)
                .inProgressComplaintsCount(inProgressComplaints)
                .expectedMonthlyRent(expectedMonthlyRent)
                .collectedThisMonth(collectedThisMonth)
                .pendingRentTotal(pendingRentTotal)
                .overdueRentTotal(overdueRentTotal)
                .overdueInvoicesCount(overdueInvoicesCount)
                .pendingInvitationsCount(pendingInvitationsCount)
                .paidResidentsCount(paidResidents.size())
                .pendingResidentsCount(pendingResidents.size())
                .pendingVerificationCount(pendingVerificationCount)
                .successfulPaymentsCount(successfulPaymentsCount)
                .failedPaymentsCount(failedPaymentsCount)
                .prolongedPendingPaymentsCount(prolongedPendingPaymentsCount)
                .generatedInvoiceDocumentsCount(generatedInvoiceDocsCount)
                .generatedReceiptDocumentsCount(generatedReceiptDocsCount)
                .exceptionsCount(gatewayExceptions.size())
                .upcomingDueDates(upcomingDueDates.stream().limit(15).toList())
                .recentPayments(recentPayments)
                .recentDocuments(recentDocuments)
                .gatewayExceptions(gatewayExceptions.stream().limit(15).toList())
                .automatedBillingStatus(automatedBillingStatus)
                .build();
    }

    private OwnerDashboardResponse.AutomatedBillingStatus buildAutomatedBillingStatus(
            List<RentInvoice> ownerInvoices, Instant now) {
        List<BillingJobRun> runs = billingJobRunRepository.findTop20ByOrderByStartedAtDesc();
        if (runs.isEmpty()) {
            return null;
        }

        BillingJobRun latestRun = runs.get(0);
        Instant runStart = latestRun.getStartedAt() != null
                ? latestRun.getStartedAt().minusMillis(10)
                : now.minus(1, ChronoUnit.HOURS);
        Instant runEnd = (latestRun.getCompletedAt() != null ? latestRun.getCompletedAt() : now).plusMillis(10);

        // Compute counts strictly from this owner's invoices so multi-owner billing telemetry never leaks across tenants
        int ownerInvoicesGenerated = (int) ownerInvoices.stream()
                .filter(inv -> inv.getCreatedAt() != null
                        && !inv.getCreatedAt().isBefore(runStart)
                        && !inv.getCreatedAt().isAfter(runEnd)
                        && inv.getNotes() != null
                        && inv.getNotes().startsWith("Automated"))
                .count();
        int ownerLateFeesApplied = (int) ownerInvoices.stream()
                .filter(inv -> inv.getLateFeeAppliedAt() != null
                        && !inv.getLateFeeAppliedAt().isBefore(runStart)
                        && !inv.getLateFeeAppliedAt().isAfter(runEnd))
                .count();

        String safeFailure = null;
        if ("FAILED".equalsIgnoreCase(latestRun.getStatus())
                && latestRun.getErrorMessage() != null
                && !latestRun.getErrorMessage().isBlank()) {
            String sanitized = latestRun.getErrorMessage()
                    .replaceAll("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}", "[id]")
                    .trim();
            safeFailure = sanitized.length() > 200 ? sanitized.substring(0, 200) : sanitized;
        }

        Instant lastRunAt = latestRun.getCompletedAt() != null
                ? latestRun.getCompletedAt()
                : latestRun.getStartedAt();

        return OwnerDashboardResponse.AutomatedBillingStatus.builder()
                .lastRunAt(lastRunAt)
                .triggerSource(latestRun.getTriggerSource())
                .status(latestRun.getStatus())
                .invoicesGeneratedCount(ownerInvoicesGenerated)
                .lateFeesAppliedCount(ownerLateFeesApplied)
                .failureMessage(safeFailure)
                .build();
    }
}
