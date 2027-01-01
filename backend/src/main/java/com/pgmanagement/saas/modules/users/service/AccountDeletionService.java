package com.pgmanagement.saas.modules.users.service;

import com.pgmanagement.saas.modules.auth.repository.RefreshTokenRepository;
import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.booking.entity.DepositStatus;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.notification.repository.DeviceTokenRepository;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.PaymentSubmissionStatus;
import com.pgmanagement.saas.modules.payment.entity.RefundStatus;
import com.pgmanagement.saas.modules.payment.repository.PaymentOrderRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentRefundRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentSubmissionRepository;
import com.pgmanagement.saas.modules.resident.repository.ResidentProfileRepository;
import com.pgmanagement.saas.modules.users.entity.AccountDeletionAuditLog;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.AccountDeletionAuditLogRepository;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import com.pgmanagement.saas.shared.exception.ConflictException;
import com.pgmanagement.saas.shared.exception.UnauthorizedException;
import com.pgmanagement.saas.shared.security.JwtTokenProvider;
import com.pgmanagement.saas.shared.security.TokenRevocationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class AccountDeletionService {

    private static final int MAX_REASON_LENGTH = 250;
    private static final String DELETED_FULL_NAME = "Deleted User";
    private static final String DELETED_BUSINESS_NAME = "Deleted PG Business";

    private static final List<BookingStatus> ACTIVE_BOOKING_STATUSES =
            List.of(BookingStatus.PENDING, BookingStatus.ACTIVE, BookingStatus.NOTICE_GIVEN);
    private static final List<InvoiceStatus> OPEN_INVOICE_STATUSES =
            List.of(InvoiceStatus.ISSUED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE);
    private static final List<GatewayPaymentStatus> OPEN_GATEWAY_STATUSES =
            List.of(GatewayPaymentStatus.CREATED, GatewayPaymentStatus.PENDING, GatewayPaymentStatus.PROCESSING);
    private static final List<RefundStatus> IN_FLIGHT_REFUND_STATUSES =
            List.of(RefundStatus.INITIATED, RefundStatus.PROCESSING);

    private final UserRepository userRepository;
    private final ResidentProfileRepository residentProfileRepository;
    private final OwnerProfileRepository ownerProfileRepository;
    private final BookingRepository bookingRepository;
    private final InvoiceRepository invoiceRepository;
    private final PaymentSubmissionRepository paymentSubmissionRepository;
    private final PaymentOrderRepository paymentOrderRepository;
    private final PaymentRefundRepository paymentRefundRepository;
    private final DeviceTokenRepository deviceTokenRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final AccountDeletionAuditLogRepository auditLogRepository;
    private final JwtTokenProvider jwtTokenProvider;
    private final TokenRevocationService tokenRevocationService;

    @Transactional
    public void deleteCurrentAccount(UUID userId, String reason, String rawAccessToken) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new UnauthorizedException("User account not found"));

        if (user.getDeletedAt() != null) {
            throw new ConflictException("Account has already been deleted");
        }

        if (user.getRole() == Role.RESIDENT) {
            enforceResidentGuardrails(userId);
        } else if (user.getRole() == Role.OWNER) {
            enforceOwnerGuardrails(userId);
        }

        Instant now = Instant.now();
        String sanitizedReason = sanitizeReason(reason);
        String tombstonePhone = buildPhoneTombstone(userId);

        user.setPhone(tombstonePhone);
        user.setEmail(null);
        user.setFullName(DELETED_FULL_NAME);
        user.setPasswordHash(null);
        user.setFirebaseUid(null);
        user.setActive(false);
        user.setAccountNonLocked(false);
        user.setDeletedAt(now);
        user.setDeletionReason(sanitizedReason);
        userRepository.save(user);

        if (user.getRole() == Role.RESIDENT) {
            anonymizeResidentProfile(userId);
        } else if (user.getRole() == Role.OWNER) {
            anonymizeOwnerProfile(userId);
        }

        deviceTokenRepository.deleteAllByUserId(userId);
        refreshTokenRepository.revokeAllActiveByUserId(userId);
        revokeCurrentAccessToken(rawAccessToken);

        AccountDeletionAuditLog auditLog = AccountDeletionAuditLog.builder()
                .userId(userId)
                .role(user.getRole())
                .deletionReason(sanitizedReason)
                .deletedAt(now)
                .build();
        auditLogRepository.save(auditLog);

        log.info("Account deleted and anonymized: userId={}, role={}", userId, user.getRole());
    }

    private void enforceResidentGuardrails(UUID userId) {
        if (bookingRepository.existsByResidentIdAndStatusIn(userId, ACTIVE_BOOKING_STATUSES)) {
            throw new ConflictException(
                    "Cannot delete account while you have an active, notice-given, or pending stay. Complete checkout first.");
        }
        boolean hasUnsettledCheckout = bookingRepository.findAllByResidentIdAndStatus(userId, BookingStatus.CHECKED_OUT)
                .stream()
                .anyMatch(this::isUnsettledCheckout);
        if (hasUnsettledCheckout) {
            throw new ConflictException(
                    "Cannot delete account while a checked-out stay has an unsettled deposit, additional due, or pending refund.");
        }
        if (invoiceRepository.existsOpenUnpaidByResidentId(userId, OPEN_INVOICE_STATUSES)) {
            throw new ConflictException(
                    "Cannot delete account while you have unpaid rent invoices. Clear all pending dues first.");
        }
        if (paymentSubmissionRepository.existsByResidentIdAndStatus(userId, PaymentSubmissionStatus.PENDING_VERIFICATION)) {
            throw new ConflictException(
                    "Cannot delete account while a manual payment submission is awaiting owner verification.");
        }
        if (paymentOrderRepository.existsByResidentIdAndProviderClosedFalseAndStatusIn(userId, OPEN_GATEWAY_STATUSES)) {
            throw new ConflictException(
                    "Cannot delete account while an online payment transaction is still in progress.");
        }
        if (paymentRefundRepository.existsByResidentIdAndStatusIn(userId, IN_FLIGHT_REFUND_STATUSES)) {
            throw new ConflictException(
                    "Cannot delete account while a payment refund is still being processed.");
        }
    }

    private void enforceOwnerGuardrails(UUID userId) {
        if (bookingRepository.existsByOwnerIdAndStatusIn(userId, ACTIVE_BOOKING_STATUSES)) {
            throw new ConflictException(
                    "Cannot delete account while active, notice-given, or pending resident bookings exist across your properties.");
        }
        boolean hasUnsettledCheckout = bookingRepository.findAllByOwnerIdAndStatus(userId, BookingStatus.CHECKED_OUT)
                .stream()
                .anyMatch(this::isUnsettledCheckout);
        if (hasUnsettledCheckout) {
            throw new ConflictException(
                    "Cannot delete account while a checked-out booking has an unsettled deposit, additional due, or pending refund.");
        }
        if (invoiceRepository.existsOpenUnpaidByOwnerId(userId, OPEN_INVOICE_STATUSES)) {
            throw new ConflictException(
                    "Cannot delete account while unpaid resident invoices remain open across your properties.");
        }
        if (paymentSubmissionRepository.existsByOwnerIdAndStatus(userId, PaymentSubmissionStatus.PENDING_VERIFICATION)) {
            throw new ConflictException(
                    "Cannot delete account while manual payment confirmations are pending verification.");
        }
        if (paymentOrderRepository.existsByOwnerIdAndProviderClosedFalseAndStatusIn(userId, OPEN_GATEWAY_STATUSES)) {
            throw new ConflictException(
                    "Cannot delete account while online payment orders are still in progress.");
        }
        if (paymentRefundRepository.existsByOwnerIdAndStatusIn(userId, IN_FLIGHT_REFUND_STATUSES)) {
            throw new ConflictException(
                    "Cannot delete account while payment refunds are still being processed.");
        }
    }

    private boolean isUnsettledCheckout(Booking b) {
        return (!b.isSettlementRecorded()
                && b.getDepositStatus() == DepositStatus.PAID
                && b.getRefundableDepositPaise() > 0)
                || b.getAdditionalDuePaise() > 0
                || (b.getRefundPaise() > 0
                && (b.getRefundReference() == null || b.getRefundReference().isBlank()));
    }

    private void anonymizeResidentProfile(UUID userId) {
        residentProfileRepository.findByUserId(userId).ifPresent(profile -> {
            profile.setEmergencyContactName(null);
            profile.setEmergencyContactPhone(null);
            profile.setPermanentAddress(null);
            profile.setIdProofType(null);
            profile.setIdProofLast4(null);
            profile.setOccupation(null);
            profile.setKycRejectionReason(null);
            profile.setKycVerified(false);
            residentProfileRepository.save(profile);
        });
    }

    private void anonymizeOwnerProfile(UUID userId) {
        ownerProfileRepository.findByUserId(userId).ifPresent(profile -> {
            profile.setBusinessName(DELETED_BUSINESS_NAME);
            profile.setGstNumber(null);
            profile.setPanNumber(null);
            profile.setSupportPhone(null);
            profile.setSupportEmail(null);
            profile.setAddress(null);
            profile.setCity(null);
            profile.setState(null);
            profile.setPostalCode(null);
            profile.setUpiId(null);
            profile.setUpiPayeeName(null);
            profile.setBankAccountHolder(null);
            profile.setBankName(null);
            profile.setBankAccountNumber(null);
            profile.setBankIfscCode(null);
            profile.setGatewaySubMerchantId(null);
            profile.setGatewaySplitLabel(null);
            profile.setGatewayOnboardingNotes(null);
            ownerProfileRepository.save(profile);
        });
    }

    private void revokeCurrentAccessToken(String rawAccessToken) {
        if (rawAccessToken != null && !rawAccessToken.isBlank() && jwtTokenProvider.validateAccessToken(rawAccessToken)) {
            String jti = jwtTokenProvider.getJtiFromToken(rawAccessToken);
            Date expiresAt = jwtTokenProvider.getExpirationFromToken(rawAccessToken);
            if (jti != null && expiresAt != null) {
                tokenRevocationService.revokeAccessToken(jti, expiresAt.toInstant());
            }
        }
    }

    private String buildPhoneTombstone(UUID userId) {
        String hex = userId.toString().replace("-", "").toLowerCase(Locale.ROOT);
        // users.phone is VARCHAR(20) UNIQUE NOT NULL -> "del_" (4) + 16 hex chars = 20 chars exact
        return "del_" + hex.substring(0, 16);
    }

    private String sanitizeReason(String rawReason) {
        if (rawReason == null) {
            return null;
        }
        String trimmed = rawReason.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        return trimmed.length() > MAX_REASON_LENGTH ? trimmed.substring(0, MAX_REASON_LENGTH) : trimmed;
    }
}
