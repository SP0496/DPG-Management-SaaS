package com.pgmanagement.saas.modules.payment.repository;

import com.pgmanagement.saas.modules.payment.entity.PaymentSubmission;
import com.pgmanagement.saas.modules.payment.entity.PaymentSubmissionStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentSubmissionRepository extends JpaRepository<PaymentSubmission, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM PaymentSubmission s WHERE s.id = :id AND s.ownerId = :ownerId")
    Optional<PaymentSubmission> findOwnedForUpdate(UUID id, UUID ownerId);

    Optional<PaymentSubmission> findByIdempotencyKey(String idempotencyKey);

    Optional<PaymentSubmission> findByIdAndOwnerId(UUID id, UUID ownerId);

    Optional<PaymentSubmission> findByIdAndResidentId(UUID id, UUID residentId);

    boolean existsByOwnerIdAndNormalizedUtr(UUID ownerId, String normalizedUtr);

    boolean existsByOwnerIdAndNormalizedUtrAndStatusIn(
            UUID ownerId, String normalizedUtr, List<PaymentSubmissionStatus> statuses);

    List<PaymentSubmission> findAllByOwnerIdOrderBySubmittedAtDesc(UUID ownerId);

    List<PaymentSubmission> findAllByResidentIdOrderBySubmittedAtDesc(UUID residentId);

    List<PaymentSubmission> findAllByInvoiceIdOrderBySubmittedAtDesc(UUID invoiceId);

    long countByOwnerIdAndStatus(UUID ownerId, PaymentSubmissionStatus status);

    long countByOwnerIdAndPropertyIdAndStatus(UUID ownerId, UUID propertyId, PaymentSubmissionStatus status);

    boolean existsByResidentIdAndStatus(UUID residentId, PaymentSubmissionStatus status);

    boolean existsByOwnerIdAndStatus(UUID ownerId, PaymentSubmissionStatus status);
}
