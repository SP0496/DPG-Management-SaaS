package com.pgmanagement.saas.modules.payment.repository;

import com.pgmanagement.saas.modules.payment.entity.DocumentType;
import com.pgmanagement.saas.modules.payment.entity.PaymentDocument;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PaymentDocumentRepository extends JpaRepository<PaymentDocument, UUID> {

    Optional<PaymentDocument> findByDocDedupeKey(String docDedupeKey);

    Optional<PaymentDocument> findByIdAndOwnerId(UUID id, UUID ownerId);

    Optional<PaymentDocument> findByIdAndResidentId(UUID id, UUID residentId);

    Optional<PaymentDocument> findFirstByInvoiceIdAndDocumentTypeOrderByGeneratedAtDesc(
            UUID invoiceId, DocumentType documentType);

    Optional<PaymentDocument> findFirstByPaymentIdAndDocumentTypeOrderByGeneratedAtDesc(
            UUID paymentId, DocumentType documentType);

    Optional<PaymentDocument> findFirstByPaymentOrderIdAndDocumentTypeOrderByGeneratedAtDesc(
            UUID paymentOrderId, DocumentType documentType);

    Optional<PaymentDocument> findFirstBySubmissionIdAndDocumentTypeOrderByGeneratedAtDesc(
            UUID submissionId, DocumentType documentType);

    List<PaymentDocument> findAllByOwnerIdOrderByGeneratedAtDesc(UUID ownerId);

    List<PaymentDocument> findAllByOwnerIdAndPropertyIdOrderByGeneratedAtDesc(UUID ownerId, UUID propertyId);

    List<PaymentDocument> findAllByResidentIdOrderByGeneratedAtDesc(UUID residentId);

    List<PaymentDocument> findAllByPaymentIdOrderByGeneratedAtDesc(UUID paymentId);

    List<PaymentDocument> findAllByPaymentOrderIdOrderByGeneratedAtDesc(UUID paymentOrderId);
}
