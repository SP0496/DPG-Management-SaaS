package com.pgmanagement.saas.modules.payment.dto.response;

import com.pgmanagement.saas.modules.payment.entity.DocumentType;
import com.pgmanagement.saas.modules.payment.entity.PaymentDocument;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.UUID;

@Data
@Builder
public class PaymentDocumentResponse {

    private UUID id;
    private DocumentType documentType;
    private String documentNumber;
    private String filename;
    private UUID ownerId;
    private UUID propertyId;
    private UUID bookingId;
    private UUID residentId;
    private UUID invoiceId;
    private UUID paymentId;
    private UUID paymentOrderId;
    private UUID submissionId;
    private String sha256Checksum;
    private long sizeBytes;
    private Instant generatedAt;

    public static PaymentDocumentResponse from(PaymentDocument doc, String filename) {
        return PaymentDocumentResponse.builder()
                .id(doc.getId())
                .documentType(doc.getDocumentType())
                .documentNumber(doc.getDocumentNumber())
                .filename(filename)
                .ownerId(doc.getOwnerId())
                .propertyId(doc.getPropertyId())
                .bookingId(doc.getBookingId())
                .residentId(doc.getResidentId())
                .invoiceId(doc.getInvoiceId())
                .paymentId(doc.getPaymentId())
                .paymentOrderId(doc.getPaymentOrderId())
                .submissionId(doc.getSubmissionId())
                .sha256Checksum(doc.getSha256Checksum())
                .sizeBytes(doc.getSizeBytes())
                .generatedAt(doc.getGeneratedAt())
                .build();
    }
}
