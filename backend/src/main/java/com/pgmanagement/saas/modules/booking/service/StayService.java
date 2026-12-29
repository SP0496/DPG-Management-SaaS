package com.pgmanagement.saas.modules.booking.service;

import com.pgmanagement.saas.modules.booking.dto.request.GiveNoticeRequest;
import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.booking.entity.DepositStatus;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.invoice.service.RentAutomationService;
import com.pgmanagement.saas.modules.payment.dto.request.RecordPaymentRequest;
import com.pgmanagement.saas.modules.payment.entity.PaymentMethod;
import com.pgmanagement.saas.modules.payment.service.PaymentService;
import com.pgmanagement.saas.modules.room.entity.BedStatus;
import com.pgmanagement.saas.modules.room.repository.BedRepository;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ConflictException;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@Transactional
@RequiredArgsConstructor
public class StayService {
    private final BookingRepository bookings;
    private final BookingService bookingService;
    private final BedRepository beds;
    private final RentAutomationService billing;
    private final InvoiceRepository invoices;
    private final PaymentService payments;
    private final JdbcTemplate sql;

    public record JoiningCredit(@NotBlank @Size(max = 120) String reference, @NotNull PaymentMethod paymentMethod) {
        public String normalized() { return reference.trim().toUpperCase(Locale.ROOT); }
    }
    public record SettlementCredit(@NotBlank @Size(max = 120) String reference, @NotNull PaymentMethod paymentMethod,
                                   @Positive long amountPaise) {}
    public record Evidence(@NotBlank @Size(max = 120) String reference) {
        public String normalized() { return reference.trim().toUpperCase(Locale.ROOT); }
    }
    public record Deduction(@NotBlank @Size(max = 250) String reason,
                            @Positive @Max(999999999999L) long amountPaise) {}
    public record Inspection(@NotNull @Size(max = 100) List<@Valid @NotNull Deduction> deductions,
                             @Size(max = 1000) String notes) {}
    private static final String JOINING_CONFIRMED = "Joining date confirmed";
    public record Confirmation(@NotNull LocalDate checkInDate, @NotNull @PositiveOrZero Long joiningRentPaise,
                               @NotNull @PositiveOrZero Long depositPaise,
                               @NotNull @PositiveOrZero Long refundableDepositPaise) {}
    public record Entry(String event, LocalDate date, java.time.Instant recordedAt) {}
    public record Accommodation(String propertyName, String roomNumber, String bedCode, int noticePeriodDays, int noticeDeadlineDay) {}
    public record Details(UUID bookingId, boolean noticeApproved, boolean ownerInitiated,
                          boolean includeJoiningDay, long joiningRentPaise, long depositPaise,
                          long refundableDepositPaise, String joiningReference, boolean settled,
                          List<Deduction> deductions, long refundPaise, long additionalDuePaise,
                          String refundReference, String notes, boolean joiningConfirmed,
                          Accommodation accommodation, List<Entry> history, Long originalRentPaise,
                          String settlementCreditReference, String settlementCreditMethod, String joiningMethod,
                          LocalDate noticeDueDate, LocalDate noticeSubmittedDate) {}

    @Transactional(readOnly = true)
    public Details get(UUID id, UUID actor, Role role) {
        var booking = role == Role.OWNER ? bookings.findByIdAndOwnerId(id, actor)
                : bookings.findByIdAndResidentId(id, actor);
        return details(booking.orElseThrow(() -> new ResourceNotFoundException("Stay not found")));
    }

    private Booking lock(UUID id, UUID owner) {
        return bookings.lockById(id).filter(b -> owner.equals(b.getOwnerId()))
                .orElseThrow(() -> new ResourceNotFoundException("Stay not found"));
    }

    private static LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Kolkata")); }

    private long deposit(Booking b) {
        return MoneyUtils.toPaise(b.getSecurityDepositAmount());
    }

    private long refundable(Booking b) {
        // Pre-V11 agreements did not split the deposit. Do not withhold any part by default.
        return b.getOriginalRentPaise() == null ? deposit(b) : b.getRefundableDepositPaise();
    }

    private Details details(Booking b) {
        List<Deduction> rows = sql.query("SELECT reason, amount_paise FROM stay_deductions "
                + "WHERE booking_id=? ORDER BY position_no", (rs, i) ->
                new Deduction(rs.getString(1), rs.getLong(2)), b.getId());
        long joining = b.getJoiningRentPaise() != null ? b.getJoiningRentPaise()
                : invoices.findByBookingIdAndBillingMonthAndStatusNot(b.getId(), b.getCheckInDate().withDayOfMonth(1),
                    InvoiceStatus.CANCELLED).map(i -> i.getTotalAmountPaise()).orElse(0L);
        var history = sql.query("""
                SELECT event_type, effective_date, created_at FROM stay_events
                WHERE booking_id=? ORDER BY created_at, id
                """, (rs, i) -> new Entry(rs.getString(1), rs.getObject(2, LocalDate.class),
                        rs.getTimestamp(3).toInstant()), b.getId());
        var accommodation = sql.query("""
                SELECT p.name, r.room_number, bed.bed_code, p.notice_period_days, p.notice_deadline_day
                FROM beds bed JOIN rooms r ON r.id=bed.room_id JOIN properties p ON p.id=r.property_id
                WHERE bed.id=? AND r.id=? AND p.id=? AND p.owner_id=?
                """, (rs, i) -> new Accommodation(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4), rs.getInt(5)),
                b.getBedId(), b.getRoomId(), b.getPropertyId(), b.getOwnerId()).stream().findFirst().orElse(null);
        return new Details(b.getId(), b.isNoticeApproved(), b.isOwnerInitiated(), b.isIncludeJoiningDay(),
                joining, deposit(b), refundable(b), b.getJoiningReference(), b.isSettlementRecorded(),
                rows, b.getRefundPaise(), b.getAdditionalDuePaise(), b.getRefundReference(), b.getNotes(),
                history.stream().anyMatch(e -> JOINING_CONFIRMED.equals(e.event())),
                accommodation, history, b.getOriginalRentPaise(),
                b.getSettlementCreditReference(), b.getSettlementCreditMethod(), b.getJoiningMethod(),
                b.getNoticeDueDate(), b.getNoticeSubmittedDate());
    }

    public Details confirmJoining(UUID id, UUID resident, Confirmation request) {
        Booking b = bookings.lockById(id).filter(stay -> resident.equals(stay.getResidentId()))
                .orElseThrow(() -> new ResourceNotFoundException("Stay not found"));
        if (!b.getCheckInDate().equals(request.checkInDate())
                || !request.joiningRentPaise().equals(b.getJoiningRentPaise())
                || request.depositPaise() != deposit(b) || request.refundableDepositPaise() != refundable(b)) {
            throw new ConflictException("Review the current joining date and amounts");
        }
        Details current = details(b);
        if (current.joiningConfirmed()) return current;
        if (b.getStatus() != BookingStatus.PENDING) throw new ConflictException("No pending reservation");
        bookingService.stayEvent(b, resident, JOINING_CONFIRMED, b.getCheckInDate(), null);
        return details(b);
    }

    public Details activate(UUID id, UUID owner, JoiningCredit proof) {
        proof.paymentMethod().requireDirectMethod();
        Booking b = lock(id, owner);
        if (proof.normalized().equals(b.getJoiningReference())) {
            if (!proof.paymentMethod().name().equals(b.getJoiningMethod())) {
                throw new ConflictException("Joining credit already recorded with another method");
            }
            return details(b);
        }
        if (b.getStatus() != BookingStatus.PENDING || b.getCheckInDate().isAfter(today())
                || b.getJoiningRentPaise() == null) {
            throw new ConflictException("Only a reserved stay due for check-in can be confirmed");
        }
        if (!details(b).joiningConfirmed()) {
            throw new ConflictException("The tenant must confirm their joining date and amounts first");
        }
        var bed = beds.findByIdAndOwnerIdForUpdate(b.getBedId(), owner)
                .orElseThrow(() -> new ResourceNotFoundException("Bed not found"));
        if (bed.getStatus() != BedStatus.RESERVED) throw new ConflictException("Reservation is unavailable");
        bed.setStatus(BedStatus.OCCUPIED);
        if (b.getJoiningRentPaise() == 0) payments.checkReference(owner, proof.normalized());
        b.setJoiningReference(proof.normalized());
        b.setJoiningMethod(proof.paymentMethod().name());
        b.setDepositStatus(DepositStatus.PAID);
        b.setStatus(BookingStatus.ACTIVE);
        bookings.flush();
        bookingService.syncResidentAssignment(b);
        if (b.getJoiningRentPaise() > 0) {
            LocalDate month = b.getCheckInDate().withDayOfMonth(1);
            billing.ensureMonthlyObligationForBooking(id, month);
            var invoice = invoices.findByBookingIdAndBillingMonthAndStatusNot(id, month, InvoiceStatus.CANCELLED)
                    .orElseThrow(() -> new ConflictException("Joining invoice unavailable"));
            if (invoice.getTotalAmountPaise() != b.getJoiningRentPaise() || invoice.getPaidAmountPaise() != 0) {
                throw new ConflictException("Review the joining invoice before activation");
            }
            var payment = new RecordPaymentRequest();
            payment.setInvoiceId(invoice.getId());
            payment.setAmount(MoneyUtils.toRupees(b.getJoiningRentPaise()));
            payment.setReferenceNumber(proof.normalized());
            payment.setPaymentMethod(proof.paymentMethod());
            payment.setIdempotencyKey("joining-" + id);
            payment.setNotes("Joining rent verified by owner. Deposit accounted separately.");
            payments.recordPayment(owner, payment);
        }
        bookingService.stayEvent(b, owner, "Joining payment confirmed", b.getCheckInDate(), null);
        return details(b);
    }

    public Details review(UUID id, UUID owner, GiveNoticeRequest request) {
        Booking b = lock(id, owner);
        LocalDate date = request.getExpectedCheckOutDate();
        if (b.getStatus() != BookingStatus.NOTICE_GIVEN) throw new ConflictException("No pending departure");
        if (date.isBefore(today()) || date.isBefore(b.getCheckInDate())) throw new BadRequestException("Invalid departure date");
        if (!date.equals(b.getExpectedCheckOutDate()) && (request.getNotes() == null || request.getNotes().isBlank())) {
            throw new BadRequestException("Explain the date change");
        }
        if (b.isNoticeApproved() && date.equals(b.getExpectedCheckOutDate())) return details(b);
        b.setExpectedCheckOutDate(date);
        b.setNoticeApproved(true);
        if (request.getNotes() != null) b.setNotes(request.getNotes());
        bookingService.stayEvent(b, owner, "Departure approved", date, request.getNotes());
        return details(b);
    }

    public Details settle(UUID id, UUID owner, Inspection inspection) {
        Booking b = lock(id, owner);
        if (b.getStatus() != BookingStatus.CHECKED_OUT || b.isSettlementRecorded()
                || b.getDepositStatus() == DepositStatus.REFUNDED) {
            throw new ConflictException("Settlement requires an unsettled physical checkout");
        }
        long held = b.getDepositStatus() == DepositStatus.PAID ? refundable(b) : 0;
        long deducted = 0;
        int position = 0;
        for (Deduction item : inspection.deductions()) {
            sql.update("INSERT INTO stay_deductions(booking_id, position_no, reason, amount_paise) VALUES(?,?,?,?)",
                    id, position++, item.reason().trim(), item.amountPaise());
            deducted = Math.addExact(deducted, item.amountPaise());
        }
        b.setSettlementRecorded(true);
        b.setRefundPaise(Math.max(0, held - deducted));
        b.setAdditionalDuePaise(Math.max(0, deducted - held));
        b.setNotes(inspection.notes());
        bookingService.stayEvent(b, owner, "Deposit settlement recorded", today(), inspection.notes());
        return details(b);
    }

    public Details recordSettlementCredit(UUID id, UUID owner, SettlementCredit credit) {
        Booking b = lock(id, owner);
        credit.paymentMethod().requireDirectMethod();
        String reference = credit.reference().trim().toUpperCase(Locale.ROOT);
        if (!b.isSettlementRecorded() || b.getAdditionalDuePaise() != credit.amountPaise()) {
            throw new ConflictException("Verify the full assessed settlement balance");
        }
        if (b.getSettlementCreditReference() != null) {
            if (reference.equals(b.getSettlementCreditReference())
                    && credit.paymentMethod().name().equals(b.getSettlementCreditMethod())) return details(b);
            throw new ConflictException("Settlement credit already recorded");
        }
        payments.checkReference(owner, reference);
        b.setSettlementCreditReference(reference);
        b.setSettlementCreditMethod(credit.paymentMethod().name());
        bookingService.stayEvent(b, owner, "Settlement credit recorded", today(), null);
        return details(b);
    }

    public Details refund(UUID id, UUID owner, Evidence proof) {
        Booking b = lock(id, owner);
        if (proof.normalized().equals(b.getRefundReference())) return details(b);
        if (!b.isSettlementRecorded() || b.getRefundPaise() <= 0 || b.getDepositStatus() != DepositStatus.PAID) {
            throw new ConflictException("No outstanding deposit refund");
        }
        payments.checkReference(owner, proof.normalized());
        b.setRefundReference(proof.normalized());
        b.setDepositStatus(DepositStatus.REFUNDED);
        bookingService.stayEvent(b, owner, "Deposit refund recorded", today(), null);
        return details(b);
    }
}
