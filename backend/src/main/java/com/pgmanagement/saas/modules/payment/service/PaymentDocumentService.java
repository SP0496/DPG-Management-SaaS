package com.pgmanagement.saas.modules.payment.service;

import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.invoice.config.BillingAutomationProperties;
import com.pgmanagement.saas.modules.invoice.dto.response.InvoiceItemResponse;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceItemRepository;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentDocumentResponse;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentReceiptResponse;
import com.pgmanagement.saas.modules.payment.entity.DocumentType;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.Payment;
import com.pgmanagement.saas.modules.payment.entity.PaymentConfirmation;
import com.pgmanagement.saas.modules.payment.entity.PaymentDocument;
import com.pgmanagement.saas.modules.payment.entity.PaymentOrder;
import com.pgmanagement.saas.modules.payment.entity.PaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.PaymentSubmission;
import com.pgmanagement.saas.modules.payment.entity.PaymentSubmissionStatus;
import com.pgmanagement.saas.modules.payment.repository.PaymentConfirmationRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentDocumentRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentOrderRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentSubmissionRepository;
import com.pgmanagement.saas.modules.property.entity.Property;
import com.pgmanagement.saas.modules.property.repository.PropertyRepository;
import com.pgmanagement.saas.modules.room.entity.Bed;
import com.pgmanagement.saas.modules.room.entity.Room;
import com.pgmanagement.saas.modules.room.repository.BedRepository;
import com.pgmanagement.saas.modules.room.repository.RoomRepository;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Manages idempotent post-payment generation, private storage, retry recovery,
 * and role-scoped retrieval of Paid Rent Invoice PDFs and Payment Receipt PDFs.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class PaymentDocumentService {

    private static final EnumSet<PaymentStatus> VERIFIED_PAYMENT_STATUSES =
            EnumSet.of(PaymentStatus.COMPLETED, PaymentStatus.PARTIALLY_REFUNDED, PaymentStatus.REFUNDED);
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");
    private static final DateTimeFormatter MONTH_FMT = DateTimeFormatter.ofPattern("MMM yyyy");

    private final PaymentDocumentRepository documentRepository;
    private final DocumentStorageService storageService;
    private final PdfDocumentService pdfDocumentService;
    private final PaymentRepository paymentRepository;
    private final PaymentOrderRepository paymentOrderRepository;
    private final PaymentSubmissionRepository paymentSubmissionRepository;
    private final PaymentConfirmationRepository confirmationRepository;
    private final InvoiceRepository invoiceRepository;
    private final InvoiceItemRepository invoiceItemRepository;
    private final BookingRepository bookingRepository;
    private final PropertyRepository propertyRepository;
    private final RoomRepository roomRepository;
    private final BedRepository bedRepository;
    private final OwnerProfileRepository ownerProfileRepository;
    private final UserRepository userRepository;
    private final BillingAutomationProperties automationProperties;

    /**
     * Generates and privately stores Paid Invoice PDF & Receipt PDF without ever aborting
     * or rolling back the already-verified payment transaction if storage temporarily fails.
     */
    public void tryGenerateDocumentsSafely(UUID paymentId, UUID paymentOrderId, UUID submissionId) {
        try {
            ensureDocumentsForVerifiedPayment(paymentId, paymentOrderId, submissionId);
        } catch (RuntimeException ex) {
            log.error("Deferred PDF document generation/storage failed for payment={} order={} submission={}: {}",
                    paymentId, paymentOrderId, submissionId, ex.getMessage());
        }
    }

    @Transactional
    public void ensureDocumentsForVerifiedPayment(UUID paymentId, UUID paymentOrderId, UUID submissionId) {
        if (paymentId == null) {
            return;
        }
        Payment payment = paymentRepository.findById(paymentId).orElse(null);
        if (payment == null || !VERIFIED_PAYMENT_STATUSES.contains(payment.getStatus())) {
            return;
        }
        RentInvoice invoice = invoiceRepository.findById(payment.getInvoiceId()).orElse(null);
        if (invoice == null) {
            return;
        }

        UUID resolvedOrderId = paymentOrderId != null ? paymentOrderId : payment.getGatewayOrderId();
        PaymentOrder order = resolvedOrderId != null
                ? paymentOrderRepository.findById(resolvedOrderId).orElse(null)
                : null;
        PaymentConfirmation conf = confirmationRepository.findByPaymentId(payment.getId()).orElse(null);
        UUID resolvedSubmissionId = submissionId != null
                ? submissionId
                : (conf != null ? conf.getSubmissionId() : null);

        String receiptNumber = resolveCanonicalReceiptNumber(payment, order, conf);
        ensureReceiptPdf(payment, invoice, order, conf, resolvedSubmissionId, receiptNumber);

        if (invoice.getStatus() == InvoiceStatus.PAID) {
            if (invoice.getPaidInvoiceIssuedAt() == null) {
                invoice.setPaidInvoiceIssuedAt(payment.getPaidAt() != null ? payment.getPaidAt() : Instant.now());
                invoiceRepository.save(invoice);
            }
            ensurePaidInvoicePdf(payment, invoice, order, conf, resolvedSubmissionId, receiptNumber);
        }
    }

    @Scheduled(cron = "${app.billing.automation.document-retry-cron:0 */15 * * * *}", zone = "Asia/Kolkata")
    public void scheduledRetryMissingDocuments() {
        if (!automationProperties.isEnabled() || !automationProperties.isSchedulerEnabled()) {
            return;
        }
        retryMissingDocumentsForAll();
    }

    public int retryMissingDocumentsForAll() {
        List<Payment> verified = paymentRepository.findAllByStatusIn(VERIFIED_PAYMENT_STATUSES);
        return retryForPayments(verified);
    }

    public int retryMissingDocumentsForOwner(UUID ownerId) {
        List<Payment> verified = paymentRepository.findAllByOwnerIdAndStatusIn(ownerId, VERIFIED_PAYMENT_STATUSES);
        return retryForPayments(verified);
    }

    private int retryForPayments(List<Payment> payments) {
        int recovered = 0;
        for (Payment payment : payments) {
            boolean needReceipt = isMissingOrUnstored("RECEIPT_PDF:PAY:" + payment.getId());
            RentInvoice invoice = invoiceRepository.findById(payment.getInvoiceId()).orElse(null);
            boolean needInvoice = invoice != null
                    && invoice.getStatus() == InvoiceStatus.PAID
                    && isMissingOrUnstored("INVOICE_PDF:INV:" + invoice.getId());
            if (needReceipt || needInvoice) {
                try {
                    ensureDocumentsForVerifiedPayment(payment.getId(), payment.getGatewayOrderId(), null);
                    recovered++;
                } catch (RuntimeException ex) {
                    log.warn("Document retry deferred again for payment={}: {}", payment.getId(), ex.getMessage());
                }
            }
        }
        return recovered;
    }

    @Transactional(readOnly = true)
    public List<PaymentDocumentResponse> listDocuments(UUID userId, Role role) {
        return listDocuments(userId, role, null);
    }

    @Transactional(readOnly = true)
    public List<PaymentDocumentResponse> listDocuments(UUID userId, Role role, UUID propertyId) {
        List<PaymentDocument> docs = role == Role.OWNER
                ? documentRepository.findAllByOwnerIdOrderByGeneratedAtDesc(userId)
                : documentRepository.findAllByResidentIdOrderByGeneratedAtDesc(userId);
        return docs.stream()
                .filter(item -> propertyId == null || role != Role.OWNER || propertyId.equals(item.getPropertyId()))
                .map(d -> PaymentDocumentResponse.from(d, buildFilename(d))).toList();
    }

    @Transactional(readOnly = true)
    public List<PaymentDocumentResponse> listDocumentsForPayment(UUID paymentId, UUID userId, Role role) {
        Payment payment = findScopedPayment(paymentId, userId, role);
        return documentRepository.findAllByPaymentIdOrderByGeneratedAtDesc(payment.getId()).stream()
                .map(d -> PaymentDocumentResponse.from(d, buildFilename(d)))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<PaymentDocumentResponse> listDocumentsForGatewayOrder(UUID orderId, UUID userId, Role role) {
        PaymentOrder order = findScopedOrder(orderId, userId, role);
        return documentRepository.findAllByPaymentOrderIdOrderByGeneratedAtDesc(order.getId()).stream()
                .map(d -> PaymentDocumentResponse.from(d, buildFilename(d)))
                .toList();
    }

    @Transactional(readOnly = true)
    public PaymentDocumentResponse getScopedDocumentMetadata(UUID documentId, UUID userId, Role role) {
        PaymentDocument doc = findScopedDocument(documentId, userId, role);
        return PaymentDocumentResponse.from(doc, buildFilename(doc));
    }

    @Transactional
    public PdfDownloadResult downloadDocumentById(UUID documentId, UUID userId, Role role) {
        PaymentDocument doc = findScopedDocument(documentId, userId, role);
        if (doc.getDocumentType() == DocumentType.INVOICE_PDF) {
            return downloadPaidInvoicePdf(doc.getInvoiceId(), userId, role);
        }
        if (doc.getPaymentId() != null) {
            return downloadReceiptPdfForPayment(doc.getPaymentId(), userId, role);
        }
        byte[] bytes = storageService.readPdf(doc.getStoragePath());
        return new PdfDownloadResult(buildFilename(doc), bytes, doc.getDocumentNumber());
    }

    @Transactional
    public PdfDownloadResult downloadPaidInvoicePdf(UUID invoiceId, UUID userId, Role role) {
        RentInvoice invoice = findScopedInvoice(invoiceId, userId, role);
        if (invoice.getStatus() != InvoiceStatus.PAID) {
            throw new BadRequestException(
                    "Paid rent invoice PDF is only available after backend verification of successful payment");
        }
        Payment verifiedPayment = paymentRepository.findAllByInvoiceIdOrderByPaidAtDesc(invoice.getId()).stream()
                .filter(p -> VERIFIED_PAYMENT_STATUSES.contains(p.getStatus()))
                .findFirst()
                .orElseThrow(() -> new BadRequestException(
                        "No backend-verified payment found for this invoice"));

        String dedupeKey = "INVOICE_PDF:INV:" + invoice.getId();
        PaymentDocument doc = documentRepository.findByDocDedupeKey(dedupeKey).orElse(null);
        if (doc == null || !storageService.exists(doc.getStoragePath())) {
            ensureDocumentsForVerifiedPayment(verifiedPayment.getId(), verifiedPayment.getGatewayOrderId(), null);
            doc = documentRepository.findByDocDedupeKey(dedupeKey)
                    .orElseThrow(() -> new BadRequestException("Invoice PDF could not be generated"));
        }

        byte[] bytes = storageService.readPdf(doc.getStoragePath());
        return new PdfDownloadResult(buildFilename(doc), bytes, doc.getDocumentNumber());
    }

    @Transactional
    public PdfDownloadResult downloadPaidInvoicePdfForPayment(UUID paymentId, UUID userId, Role role) {
        Payment payment = findScopedPayment(paymentId, userId, role);
        if (!VERIFIED_PAYMENT_STATUSES.contains(payment.getStatus())) {
            throw new BadRequestException("Paid rent invoice PDF requires a verified successful payment");
        }
        return downloadPaidInvoicePdf(payment.getInvoiceId(), userId, role);
    }

    @Transactional
    public PdfDownloadResult downloadPaidInvoicePdfForGatewayOrder(UUID orderId, UUID userId, Role role) {
        PaymentOrder order = findScopedOrder(orderId, userId, role);
        if (order.getPaymentId() == null
                || (order.getStatus() != GatewayPaymentStatus.SUCCESS
                && order.getStatus() != GatewayPaymentStatus.PARTIALLY_REFUNDED
                && order.getStatus() != GatewayPaymentStatus.REFUNDED)) {
            throw new BadRequestException(
                    "Paid rent invoice PDF is only available after backend verification of successful payment");
        }
        return downloadPaidInvoicePdf(order.getInvoiceId(), userId, role);
    }

    @Transactional
    public PdfDownloadResult downloadPaidInvoicePdfForSubmission(UUID submissionId, UUID userId, Role role) {
        PaymentSubmission submission = findScopedSubmission(submissionId, userId, role);
        if (submission.getStatus() != PaymentSubmissionStatus.CONFIRMED) {
            throw new BadRequestException(
                    "Paid rent invoice PDF is not available until payment verification is CONFIRMED");
        }
        return downloadPaidInvoicePdf(submission.getInvoiceId(), userId, role);
    }

    @Transactional
    public PdfDownloadResult downloadReceiptPdfForPayment(UUID paymentId, UUID userId, Role role) {
        Payment payment = findScopedPayment(paymentId, userId, role);
        if (!VERIFIED_PAYMENT_STATUSES.contains(payment.getStatus())) {
            throw new BadRequestException("Official rent receipt PDF requires a verified payment");
        }
        String dedupeKey = "RECEIPT_PDF:PAY:" + payment.getId();
        PaymentDocument doc = documentRepository.findByDocDedupeKey(dedupeKey).orElse(null);
        if (doc == null || !storageService.exists(doc.getStoragePath())) {
            ensureDocumentsForVerifiedPayment(payment.getId(), payment.getGatewayOrderId(), null);
            doc = documentRepository.findByDocDedupeKey(dedupeKey)
                    .orElseThrow(() -> new BadRequestException("Receipt PDF could not be generated"));
        }

        byte[] bytes = storageService.readPdf(doc.getStoragePath());
        return new PdfDownloadResult(buildFilename(doc), bytes, doc.getDocumentNumber());
    }

    @Transactional
    public PdfDownloadResult downloadReceiptPdfForGatewayOrder(UUID orderId, UUID userId, Role role) {
        PaymentOrder order = findScopedOrder(orderId, userId, role);
        if (order.getPaymentId() == null) {
            throw new BadRequestException(
                    "Official rent receipt PDF is only available after backend payment confirmation");
        }
        return downloadReceiptPdfForPayment(order.getPaymentId(), userId, role);
    }

    @Transactional
    public PdfDownloadResult downloadReceiptPdfForSubmission(UUID submissionId, UUID userId, Role role) {
        PaymentSubmission submission = findScopedSubmission(submissionId, userId, role);
        if (submission.getStatus() != PaymentSubmissionStatus.CONFIRMED) {
            throw new BadRequestException(
                    "Official paid receipt is not available until payment verification is CONFIRMED");
        }
        PaymentConfirmation conf = confirmationRepository.findBySubmissionId(submission.getId())
                .orElseThrow(() -> new BadRequestException("Verification confirmation record not found"));
        if (conf.getPaymentId() == null) {
            throw new BadRequestException("Linked verified payment record not found");
        }
        return downloadReceiptPdfForPayment(conf.getPaymentId(), userId, role);
    }

    private void ensureReceiptPdf(
            Payment payment,
            RentInvoice invoice,
            PaymentOrder order,
            PaymentConfirmation conf,
            UUID submissionId,
            String receiptNumber) {
        String dedupeKey = "RECEIPT_PDF:PAY:" + payment.getId();
        Optional<PaymentDocument> existingOpt = documentRepository.findByDocDedupeKey(dedupeKey);
        if (existingOpt.isPresent() && storageService.exists(existingOpt.get().getStoragePath())) {
            return;
        }

        Booking booking = bookingRepository.findById(invoice.getBookingId()).orElse(null);
        Property property = propertyRepository.findById(invoice.getPropertyId()).orElse(null);
        Room room = booking != null ? roomRepository.findById(booking.getRoomId()).orElse(null) : null;
        Bed bed = booking != null ? bedRepository.findById(booking.getBedId()).orElse(null) : null;
        OwnerProfile ownerProfile = ownerProfileRepository.findByUserId(payment.getOwnerId()).orElse(null);
        User ownerUser = userRepository.findById(payment.getOwnerId()).orElse(null);
        User resident = userRepository.findById(payment.getResidentId()).orElse(null);

        String docNumber = existingOpt.map(PaymentDocument::getDocumentNumber).orElse(receiptNumber);
        String propertyAddress = formatPropertyAddress(property);

        PaymentReceiptResponse receiptModel = PaymentReceiptResponse.builder()
                .receiptNumber(docNumber)
                .paymentId(payment.getId())
                .invoiceId(invoice.getId())
                .invoiceNumber(invoice.getInvoiceNumber())
                .billingMonth(invoice.getBillingMonth())
                .propertyName(property != null ? property.getName() : "PG Property")
                .propertyAddress(propertyAddress)
                .roomNumber(room != null ? room.getRoomNumber() : "-")
                .bedNumber(bed != null ? bed.getBedCode() : "-")
                .ownerBusinessName(resolveOwnerBusinessName(ownerProfile, ownerUser))
                .ownerPhone(ownerUser != null ? ownerUser.getPhone() : (property != null ? property.getEmergencyContact() : "-"))
                .residentName(resident != null ? resident.getFullName() : "PG Resident")
                .residentPhone(resident != null ? resident.getPhone() : "-")
                .paymentMethod(payment.getPaymentMethod())
                .amount(payment.getAmount())
                .currency(payment.getCurrency())
                .referenceNumber(firstNonBlank(payment.getReferenceNumber(),
                        order != null ? order.getBankRefNum() : null,
                        order != null ? order.getProviderPaymentId() : null,
                        order != null ? order.getMerchantTxnId() : null))
                .status(payment.getStatus())
                .notes(payment.getNotes())
                .paidAt(payment.getPaidAt())
                .build();

        long remainingPaise = Math.max(0L, resolveTotalPaise(invoice) - resolvePaidPaise(invoice));
        String verificationSource = order != null
                ? (order.getProvider() + "_VERIFIED (" + order.getMerchantTxnId() + ")")
                : (conf != null ? conf.getVerificationSource() : "OWNER_VERIFIED");
        String ownerGstin = resolveApplicableGstin(property, ownerProfile);

        byte[] pdfBytes = pdfDocumentService.generateReceiptPdf(
                receiptModel,
                room != null ? room.getFloorNumber() : 0,
                invoice.getBillingMonth() != null ? MONTH_FMT.format(invoice.getBillingMonth()) : "-",
                formatBillingPeriod(invoice),
                MoneyUtils.toRupees(remainingPaise).toPlainString(),
                verificationSource,
                ownerGstin
        );

        String filename = "GrihaSutra_Receipt_" + sanitizeFilenameToken(docNumber) + ".pdf";
        String relativePath = buildRelativeStoragePath(payment.getOwnerId(), invoice, filename);
        DocumentStorageService.StoredDocument stored = storageService.storePdf(relativePath, pdfBytes);

        saveOrUpdateDocument(
                existingOpt.orElse(null),
                DocumentType.RECEIPT_PDF,
                docNumber,
                dedupeKey,
                payment.getOwnerId(),
                invoice.getPropertyId(),
                invoice.getBookingId(),
                payment.getResidentId(),
                invoice.getId(),
                payment.getId(),
                order != null ? order.getId() : null,
                submissionId,
                stored
        );
    }

    private void ensurePaidInvoicePdf(
            Payment payment,
            RentInvoice invoice,
            PaymentOrder order,
            PaymentConfirmation conf,
            UUID submissionId,
            String receiptNumber) {
        String dedupeKey = "INVOICE_PDF:INV:" + invoice.getId();
        Optional<PaymentDocument> existingOpt = documentRepository.findByDocDedupeKey(dedupeKey);
        if (existingOpt.isPresent() && storageService.exists(existingOpt.get().getStoragePath())) {
            return;
        }

        Booking booking = bookingRepository.findById(invoice.getBookingId()).orElse(null);
        Property property = propertyRepository.findById(invoice.getPropertyId()).orElse(null);
        Room room = booking != null ? roomRepository.findById(booking.getRoomId()).orElse(null) : null;
        Bed bed = booking != null ? bedRepository.findById(booking.getBedId()).orElse(null) : null;
        OwnerProfile ownerProfile = ownerProfileRepository.findByUserId(invoice.getOwnerId()).orElse(null);
        User ownerUser = userRepository.findById(invoice.getOwnerId()).orElse(null);
        User resident = userRepository.findById(invoice.getResidentId()).orElse(null);
        List<InvoiceItemResponse> items = invoiceItemRepository.findAllByInvoiceIdOrderByCreatedAtAsc(invoice.getId())
                .stream()
                .map(InvoiceItemResponse::from)
                .toList();

        String docNumber = existingOpt.map(PaymentDocument::getDocumentNumber).orElse(invoice.getInvoiceNumber());
        String ownerGstin = resolveApplicableGstin(property, ownerProfile);
        String txRef = firstNonBlank(payment.getReferenceNumber(),
                order != null ? order.getBankRefNum() : null,
                order != null ? order.getProviderPaymentId() : null,
                order != null ? order.getMerchantTxnId() : null);

        byte[] pdfBytes = pdfDocumentService.generatePaidInvoicePdf(new PdfDocumentService.PaidInvoicePdfModel(
                invoice,
                items,
                resolveOwnerBusinessName(ownerProfile, ownerUser),
                formatOwnerAddress(ownerProfile),
                firstNonBlank(ownerProfile != null ? ownerProfile.getSupportPhone() : null,
                        ownerUser != null ? ownerUser.getPhone() : null,
                        ownerProfile != null ? ownerProfile.getSupportEmail() : null),
                ownerGstin,
                property != null ? property.getName() : "PG Property",
                formatPropertyAddress(property),
                room != null ? room.getFloorNumber() : 0,
                room != null ? room.getRoomNumber() : "-",
                bed != null ? bed.getBedCode() : "-",
                resident != null ? resident.getFullName() : "Resident",
                resident != null ? resident.getPhone() : "-",
                invoice.getPaidInvoiceIssuedAt() != null ? invoice.getPaidInvoiceIssuedAt() : payment.getPaidAt(),
                payment.getPaidAt(),
                payment.getPaymentMethod() != null ? payment.getPaymentMethod().name() : "-",
                txRef,
                receiptNumber
        ));

        String filename = "GrihaSutra_Invoice_" + sanitizeFilenameToken(docNumber) + ".pdf";
        String relativePath = buildRelativeStoragePath(invoice.getOwnerId(), invoice, filename);
        DocumentStorageService.StoredDocument stored = storageService.storePdf(relativePath, pdfBytes);

        saveOrUpdateDocument(
                existingOpt.orElse(null),
                DocumentType.INVOICE_PDF,
                docNumber,
                dedupeKey,
                invoice.getOwnerId(),
                invoice.getPropertyId(),
                invoice.getBookingId(),
                invoice.getResidentId(),
                invoice.getId(),
                payment.getId(),
                order != null ? order.getId() : null,
                submissionId != null ? submissionId : (conf != null ? conf.getSubmissionId() : null),
                stored
        );
    }

    private void saveOrUpdateDocument(
            PaymentDocument existing,
            DocumentType type,
            String documentNumber,
            String dedupeKey,
            UUID ownerId,
            UUID propertyId,
            UUID bookingId,
            UUID residentId,
            UUID invoiceId,
            UUID paymentId,
            UUID orderId,
            UUID submissionId,
            DocumentStorageService.StoredDocument stored) {
        Instant now = Instant.now();
        PaymentDocument entity = existing != null ? existing : PaymentDocument.builder()
                .documentType(type)
                .documentNumber(documentNumber)
                .docDedupeKey(dedupeKey)
                .ownerId(ownerId)
                .propertyId(propertyId)
                .bookingId(bookingId)
                .residentId(residentId)
                .invoiceId(invoiceId)
                .paymentId(paymentId)
                .paymentOrderId(orderId)
                .submissionId(submissionId)
                .createdAt(now)
                .build();

        entity.setStoragePath(stored.relativePath());
        entity.setSha256Checksum(stored.sha256Checksum());
        entity.setSizeBytes(stored.sizeBytes());
        entity.setGeneratedAt(now);

        try {
            documentRepository.save(entity);
        } catch (DataIntegrityViolationException dup) {
            log.debug("Idempotent document save skipped for dedupeKey={}", dedupeKey);
        }
    }

    private boolean isMissingOrUnstored(String dedupeKey) {
        Optional<PaymentDocument> existing = documentRepository.findByDocDedupeKey(dedupeKey);
        return existing.isEmpty() || !storageService.exists(existing.get().getStoragePath());
    }

    private String resolveCanonicalReceiptNumber(Payment payment, PaymentOrder order, PaymentConfirmation conf) {
        if (order != null && hasText(order.getReceiptNumber())) {
            return order.getReceiptNumber().trim();
        }
        if (conf != null && hasText(conf.getReceiptNumber())) {
            return conf.getReceiptNumber().trim();
        }
        return "REC-" + payment.getId().toString().substring(0, 8).toUpperCase(Locale.ROOT);
    }

    private String resolveOwnerBusinessName(OwnerProfile ownerProfile, User ownerUser) {
        if (ownerProfile != null && hasText(ownerProfile.getBusinessName())) {
            return ownerProfile.getBusinessName().trim();
        }
        return ownerUser != null && hasText(ownerUser.getFullName()) ? ownerUser.getFullName().trim() : "PG Management";
    }

    private String resolveApplicableGstin(Property property, OwnerProfile ownerProfile) {
        if (ownerProfile == null || !hasText(ownerProfile.getGstNumber())) {
            return null;
        }
        if (property != null && property.isGstEnabled()) {
            return ownerProfile.getGstNumber().trim();
        }
        return null;
    }

    private String formatPropertyAddress(Property property) {
        if (property == null) {
            return "";
        }
        return Stream.of(
                        property.getAddressLine1(),
                        property.getAddressLine2(),
                        property.getCity(),
                        property.getState(),
                        property.getPostalCode())
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.joining(", "));
    }

    private String formatOwnerAddress(OwnerProfile profile) {
        if (profile == null) {
            return "";
        }
        return Stream.of(
                        profile.getAddress(),
                        profile.getCity(),
                        profile.getState(),
                        profile.getPostalCode())
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.joining(", "));
    }

    private String formatBillingPeriod(RentInvoice invoice) {
        if (invoice.getBillingPeriodStart() != null && invoice.getBillingPeriodEnd() != null) {
            return invoice.getBillingPeriodStart().format(DATE_FMT) + " to "
                    + invoice.getBillingPeriodEnd().format(DATE_FMT);
        }
        if (invoice.getBillingMonth() != null) {
            return invoice.getBillingMonth().format(MONTH_FMT);
        }
        return "-";
    }

    private String buildRelativeStoragePath(UUID ownerId, RentInvoice invoice, String filename) {
        String ym = invoice.getBillingMonth() != null
                ? invoice.getBillingMonth().toString().substring(0, 7)
                : "general";
        return ownerId + "/" + ym + "/" + filename;
    }

    private String buildFilename(PaymentDocument doc) {
        String prefix = doc.getDocumentType() == DocumentType.INVOICE_PDF
                ? "GrihaSutra_Invoice_"
                : "GrihaSutra_Receipt_";
        return prefix + sanitizeFilenameToken(doc.getDocumentNumber()) + ".pdf";
    }

    private String sanitizeFilenameToken(String token) {
        if (token == null || token.isBlank()) {
            return "DOCUMENT";
        }
        return token.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
    }

    private PaymentDocument findScopedDocument(UUID docId, UUID userId, Role role) {
        return role == Role.OWNER
                ? documentRepository.findByIdAndOwnerId(docId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment document not found for this owner"))
                : documentRepository.findByIdAndResidentId(docId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment document not found for this resident"));
    }

    private RentInvoice findScopedInvoice(UUID invoiceId, UUID userId, Role role) {
        return role == Role.OWNER
                ? invoiceRepository.findByIdAndOwnerId(invoiceId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Invoice not found for this owner"))
                : invoiceRepository.findByIdAndResidentId(invoiceId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Invoice not found for this resident"));
    }

    private Payment findScopedPayment(UUID paymentId, UUID userId, Role role) {
        return role == Role.OWNER
                ? paymentRepository.findByIdAndOwnerId(paymentId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment record not found for this owner"))
                : paymentRepository.findByIdAndResidentId(paymentId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment record not found for this resident"));
    }

    private PaymentOrder findScopedOrder(UUID orderId, UUID userId, Role role) {
        return role == Role.OWNER
                ? paymentOrderRepository.findByIdAndOwnerId(orderId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment order not found for this owner"))
                : paymentOrderRepository.findByIdAndResidentId(orderId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment order not found for this resident"));
    }

    private PaymentSubmission findScopedSubmission(UUID submissionId, UUID userId, Role role) {
        return role == Role.OWNER
                ? paymentSubmissionRepository.findByIdAndOwnerId(submissionId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment submission not found for this owner"))
                : paymentSubmissionRepository.findByIdAndResidentId(submissionId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment submission not found for this resident"));
    }

    private long resolveTotalPaise(RentInvoice inv) {
        return inv.getTotalAmountPaise() > 0 || inv.getTotalAmount() == null
                ? inv.getTotalAmountPaise() : MoneyUtils.toPaise(inv.getTotalAmount());
    }

    private long resolvePaidPaise(RentInvoice inv) {
        return inv.getPaidAmountPaise() > 0 || inv.getPaidAmount() == null
                ? inv.getPaidAmountPaise() : MoneyUtils.toPaise(inv.getPaidAmount());
    }

    private String firstNonBlank(String... values) {
        for (String v : values) {
            if (hasText(v)) {
                return v.trim();
            }
        }
        return null;
    }

    private boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    public record PdfDownloadResult(String filename, byte[] bytes, String documentNumber) {
    }
}
