package com.pgmanagement.saas.modules.users.service;

import com.pgmanagement.saas.modules.auth.repository.RefreshTokenRepository;
import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.entity.BookingStatus;
import com.pgmanagement.saas.modules.booking.entity.DepositStatus;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.notification.repository.DeviceTokenRepository;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.entity.PaymentSubmissionStatus;
import com.pgmanagement.saas.modules.payment.repository.PaymentOrderRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentRefundRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentSubmissionRepository;
import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.resident.repository.ResidentProfileRepository;
import com.pgmanagement.saas.modules.users.entity.AccountDeletionAuditLog;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.AccountDeletionAuditLogRepository;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import com.pgmanagement.saas.shared.exception.ConflictException;
import com.pgmanagement.saas.shared.security.JwtTokenProvider;
import com.pgmanagement.saas.shared.security.TokenRevocationService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccountDeletionServiceTest {

    @Mock private UserRepository userRepository;
    @Mock private ResidentProfileRepository residentProfileRepository;
    @Mock private OwnerProfileRepository ownerProfileRepository;
    @Mock private BookingRepository bookingRepository;
    @Mock private InvoiceRepository invoiceRepository;
    @Mock private PaymentSubmissionRepository paymentSubmissionRepository;
    @Mock private PaymentOrderRepository paymentOrderRepository;
    @Mock private PaymentRefundRepository paymentRefundRepository;
    @Mock private DeviceTokenRepository deviceTokenRepository;
    @Mock private RefreshTokenRepository refreshTokenRepository;
    @Mock private AccountDeletionAuditLogRepository auditLogRepository;
    @Mock private JwtTokenProvider jwtTokenProvider;
    @Mock private TokenRevocationService tokenRevocationService;

    @InjectMocks
    private AccountDeletionService accountDeletionService;

    @Test
    void residentBlockedByActiveBookingDoesNotMutateOrRevoke() {
        UUID userId = UUID.randomUUID();
        User resident = activeUser(userId, Role.RESIDENT, "+919800001111");
        when(userRepository.findById(userId)).thenReturn(Optional.of(resident));
        when(bookingRepository.existsByResidentIdAndStatusIn(eq(userId), anyCollection())).thenReturn(true);

        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(userId, "leaving", "tok"))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("active, notice-given, or pending stay");

        verify(userRepository, never()).save(any());
        verify(deviceTokenRepository, never()).deleteAllByUserId(any());
        verify(refreshTokenRepository, never()).revokeAllActiveByUserId(any());
        verify(auditLogRepository, never()).save(any());
    }

    @Test
    void residentBlockedByUnsettledCheckoutUnpaidInvoicePendingSubmissionOrderOrRefund() {
        UUID userId = UUID.randomUUID();
        User resident = activeUser(userId, Role.RESIDENT, "+919800001112");
        when(userRepository.findById(userId)).thenReturn(Optional.of(resident));

        // Unsettled checkout (paid deposit not recorded as settled)
        Booking unsettled = Booking.builder()
                .status(BookingStatus.CHECKED_OUT)
                .settlementRecorded(false)
                .depositStatus(DepositStatus.PAID)
                .refundableDepositPaise(500000L)
                .build();
        when(bookingRepository.findAllByResidentIdAndStatus(userId, BookingStatus.CHECKED_OUT))
                .thenReturn(List.of(unsettled));
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(userId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("unsettled deposit");

        // Additional due > 0
        Booking withDue = Booking.builder()
                .status(BookingStatus.CHECKED_OUT)
                .settlementRecorded(true)
                .additionalDuePaise(15000L)
                .build();
        when(bookingRepository.findAllByResidentIdAndStatus(userId, BookingStatus.CHECKED_OUT))
                .thenReturn(List.of(withDue));
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(userId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("unsettled deposit");

        // Refund pending reference
        Booking withUnrefRefund = Booking.builder()
                .status(BookingStatus.CHECKED_OUT)
                .settlementRecorded(true)
                .refundPaise(20000L)
                .refundReference("  ")
                .build();
        when(bookingRepository.findAllByResidentIdAndStatus(userId, BookingStatus.CHECKED_OUT))
                .thenReturn(List.of(withUnrefRefund));
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(userId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("pending refund");

        when(bookingRepository.findAllByResidentIdAndStatus(userId, BookingStatus.CHECKED_OUT))
                .thenReturn(List.of());

        // Open unpaid invoice
        when(invoiceRepository.existsOpenUnpaidByResidentId(eq(userId), anyCollection())).thenReturn(true);
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(userId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("unpaid rent invoices");
        when(invoiceRepository.existsOpenUnpaidByResidentId(eq(userId), anyCollection())).thenReturn(false);

        // Pending manual submission
        when(paymentSubmissionRepository.existsByResidentIdAndStatus(userId, PaymentSubmissionStatus.PENDING_VERIFICATION))
                .thenReturn(true);
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(userId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("awaiting owner verification");
        when(paymentSubmissionRepository.existsByResidentIdAndStatus(userId, PaymentSubmissionStatus.PENDING_VERIFICATION))
                .thenReturn(false);

        // Open gateway order
        when(paymentOrderRepository.existsByResidentIdAndProviderClosedFalseAndStatusIn(eq(userId), anyCollection()))
                .thenReturn(true);
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(userId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("online payment transaction");
        when(paymentOrderRepository.existsByResidentIdAndProviderClosedFalseAndStatusIn(eq(userId), anyCollection()))
                .thenReturn(false);

        // In-flight refund
        when(paymentRefundRepository.existsByResidentIdAndStatusIn(eq(userId), anyCollection())).thenReturn(true);
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(userId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("payment refund");

        verify(userRepository, never()).save(any());
        verify(auditLogRepository, never()).save(any());
    }

    @Test
    void ownerBlockedByActiveBookingUnsettledCheckoutInvoiceSubmissionOrderOrRefund() {
        UUID ownerId = UUID.randomUUID();
        User owner = activeUser(ownerId, Role.OWNER, "+919800002221");
        when(userRepository.findById(ownerId)).thenReturn(Optional.of(owner));

        when(bookingRepository.existsByOwnerIdAndStatusIn(eq(ownerId), anyCollection())).thenReturn(true);
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(ownerId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("resident bookings");
        when(bookingRepository.existsByOwnerIdAndStatusIn(eq(ownerId), anyCollection())).thenReturn(false);

        Booking unsettled = Booking.builder()
                .status(BookingStatus.CHECKED_OUT)
                .settlementRecorded(false)
                .depositStatus(DepositStatus.PAID)
                .refundableDepositPaise(100000L)
                .build();
        when(bookingRepository.findAllByOwnerIdAndStatus(ownerId, BookingStatus.CHECKED_OUT))
                .thenReturn(List.of(unsettled));
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(ownerId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("unsettled deposit");
        when(bookingRepository.findAllByOwnerIdAndStatus(ownerId, BookingStatus.CHECKED_OUT))
                .thenReturn(List.of());

        when(invoiceRepository.existsOpenUnpaidByOwnerId(eq(ownerId), anyCollection())).thenReturn(true);
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(ownerId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("unpaid resident invoices");
        when(invoiceRepository.existsOpenUnpaidByOwnerId(eq(ownerId), anyCollection())).thenReturn(false);

        when(paymentSubmissionRepository.existsByOwnerIdAndStatus(ownerId, PaymentSubmissionStatus.PENDING_VERIFICATION))
                .thenReturn(true);
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(ownerId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("manual payment confirmations");
        when(paymentSubmissionRepository.existsByOwnerIdAndStatus(ownerId, PaymentSubmissionStatus.PENDING_VERIFICATION))
                .thenReturn(false);

        when(paymentOrderRepository.existsByOwnerIdAndProviderClosedFalseAndStatusIn(eq(ownerId), anyCollection()))
                .thenReturn(true);
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(ownerId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("online payment orders");
        when(paymentOrderRepository.existsByOwnerIdAndProviderClosedFalseAndStatusIn(eq(ownerId), anyCollection()))
                .thenReturn(false);

        when(paymentRefundRepository.existsByOwnerIdAndStatusIn(eq(ownerId), anyCollection())).thenReturn(true);
        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(ownerId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("payment refunds");

        verify(userRepository, never()).save(any());
        verify(auditLogRepository, never()).save(any());
    }

    @Test
    void residentHappyPathAnonymizesPiiRevokesTokensAndRecordsAuditLog() {
        UUID userId = UUID.randomUUID();
        User resident = activeUser(userId, Role.RESIDENT, "+919800003333");
        ResidentProfile profile = ResidentProfile.builder()
                .userId(userId)
                .emergencyContactName("Parent Name")
                .emergencyContactPhone("+919800004444")
                .permanentAddress("123 Home Road")
                .idProofType("AADHAAR")
                .idProofLast4("1234")
                .occupation("Engineer")
                .kycVerified(true)
                .kycRejectionReason("old note")
                .build();

        Date expiry = new Date(System.currentTimeMillis() + 600_000L);
        when(userRepository.findById(userId)).thenReturn(Optional.of(resident));
        when(residentProfileRepository.findByUserId(userId)).thenReturn(Optional.of(profile));
        when(jwtTokenProvider.validateAccessToken("jwt-123")).thenReturn(true);
        when(jwtTokenProvider.getJtiFromToken("jwt-123")).thenReturn("jti-abc");
        when(jwtTokenProvider.getExpirationFromToken("jwt-123")).thenReturn(expiry);

        accountDeletionService.deleteCurrentAccount(userId, "  Moved to another city  ", "jwt-123");

        assertThat(resident.getPhone()).matches("^del_[0-9a-f]{16}$").hasSize(20);
        assertThat(resident.getEmail()).isNull();
        assertThat(resident.getPasswordHash()).isNull();
        assertThat(resident.getFirebaseUid()).isNull();
        assertThat(resident.getFullName()).isEqualTo("Deleted User");
        assertThat(resident.isActive()).isFalse();
        assertThat(resident.isAccountNonLocked()).isFalse();
        assertThat(resident.getDeletedAt()).isNotNull();
        assertThat(resident.getDeletionReason()).isEqualTo("Moved to another city");

        assertThat(profile.getEmergencyContactName()).isNull();
        assertThat(profile.getEmergencyContactPhone()).isNull();
        assertThat(profile.getPermanentAddress()).isNull();
        assertThat(profile.getIdProofType()).isNull();
        assertThat(profile.getIdProofLast4()).isNull();
        assertThat(profile.getOccupation()).isNull();
        assertThat(profile.getKycRejectionReason()).isNull();
        assertThat(profile.isKycVerified()).isFalse();

        verify(userRepository).save(resident);
        verify(residentProfileRepository).save(profile);
        verify(deviceTokenRepository).deleteAllByUserId(userId);
        verify(refreshTokenRepository).revokeAllActiveByUserId(userId);
        verify(tokenRevocationService).revokeAccessToken("jti-abc", expiry.toInstant());

        ArgumentCaptor<AccountDeletionAuditLog> logCaptor = ArgumentCaptor.forClass(AccountDeletionAuditLog.class);
        verify(auditLogRepository).save(logCaptor.capture());
        assertThat(logCaptor.getValue().getUserId()).isEqualTo(userId);
        assertThat(logCaptor.getValue().getRole()).isEqualTo(Role.RESIDENT);
        assertThat(logCaptor.getValue().getDeletionReason()).isEqualTo("Moved to another city");
        assertThat(logCaptor.getValue().getDeletedAt()).isNotNull();
    }

    @Test
    void ownerHappyPathAnonymizesProfileAndRevokesTokens() {
        UUID ownerId = UUID.randomUUID();
        User owner = activeUser(ownerId, Role.OWNER, "+919800005555");
        OwnerProfile profile = OwnerProfile.builder()
                .userId(ownerId)
                .businessName("Sunshine PG")
                .gstNumber("29ABCDE1234F1Z5")
                .panNumber("ABCDE1234F")
                .supportPhone("+919800006666")
                .supportEmail("help@sunshine.example")
                .address("MG Road")
                .city("Bengaluru")
                .state("KA")
                .postalCode("560001")
                .upiId("owner@upi")
                .upiPayeeName("Owner Name")
                .bankAccountHolder("Owner Name")
                .bankName("HDFC")
                .bankAccountNumber("1234567890")
                .bankIfscCode("HDFC0001234")
                .gatewaySubMerchantId("sub_123")
                .gatewaySplitLabel("split_a")
                .gatewayOnboardingNotes("notes")
                .build();

        when(userRepository.findById(ownerId)).thenReturn(Optional.of(owner));
        when(ownerProfileRepository.findByUserId(ownerId)).thenReturn(Optional.of(profile));

        String longReason = "x".repeat(300);
        accountDeletionService.deleteCurrentAccount(ownerId, longReason, null);

        assertThat(owner.getPhone()).matches("^del_[0-9a-f]{16}$").hasSize(20);
        assertThat(owner.getDeletionReason()).hasSize(250);
        assertThat(profile.getBusinessName()).isEqualTo("Deleted PG Business");
        assertThat(profile.getGstNumber()).isNull();
        assertThat(profile.getPanNumber()).isNull();
        assertThat(profile.getSupportPhone()).isNull();
        assertThat(profile.getSupportEmail()).isNull();
        assertThat(profile.getAddress()).isNull();
        assertThat(profile.getCity()).isNull();
        assertThat(profile.getState()).isNull();
        assertThat(profile.getPostalCode()).isNull();
        assertThat(profile.getUpiId()).isNull();
        assertThat(profile.getUpiPayeeName()).isNull();
        assertThat(profile.getBankAccountHolder()).isNull();
        assertThat(profile.getBankName()).isNull();
        assertThat(profile.getBankAccountNumber()).isNull();
        assertThat(profile.getBankIfscCode()).isNull();
        assertThat(profile.getGatewaySubMerchantId()).isNull();
        assertThat(profile.getGatewaySplitLabel()).isNull();
        assertThat(profile.getGatewayOnboardingNotes()).isNull();

        verify(ownerProfileRepository).save(profile);
        verify(deviceTokenRepository).deleteAllByUserId(ownerId);
        verify(refreshTokenRepository).revokeAllActiveByUserId(ownerId);
        verify(tokenRevocationService, never()).revokeAccessToken(any(), any());
        verify(auditLogRepository).save(any(AccountDeletionAuditLog.class));
    }

    @Test
    void alreadyDeletedUserThrowsConflict() {
        UUID userId = UUID.randomUUID();
        User deleted = activeUser(userId, Role.RESIDENT, "del_0123456789abcdef");
        deleted.setDeletedAt(Instant.now());
        when(userRepository.findById(userId)).thenReturn(Optional.of(deleted));

        assertThatThrownBy(() -> accountDeletionService.deleteCurrentAccount(userId, null, null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("already been deleted");
    }

    private User activeUser(UUID id, Role role, String phone) {
        return User.builder()
                .id(id)
                .role(role)
                .phone(phone)
                .email("user@example.com")
                .passwordHash("hashed")
                .firebaseUid("fb-" + id)
                .fullName("Test User")
                .active(true)
                .accountNonLocked(true)
                .build();
    }
}
