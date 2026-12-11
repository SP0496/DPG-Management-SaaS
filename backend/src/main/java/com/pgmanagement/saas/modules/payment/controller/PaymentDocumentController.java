package com.pgmanagement.saas.modules.payment.controller;

import com.pgmanagement.saas.modules.payment.dto.response.PaymentDocumentResponse;
import com.pgmanagement.saas.modules.payment.service.PaymentDocumentService;
import com.pgmanagement.saas.shared.dto.ApiResponse;
import com.pgmanagement.saas.shared.security.TenantContext;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/payments/documents")
@RequiredArgsConstructor
@Tag(name = "Payment Documents", description = "Post-payment verified PDF invoices and receipts management")
public class PaymentDocumentController {

    private final PaymentDocumentService paymentDocumentService;

    @GetMapping
    @Operation(summary = "List generated post-payment PDF invoices and receipts scoped to owner or resident")
    public ResponseEntity<ApiResponse<List<PaymentDocumentResponse>>> listDocuments(@RequestParam(required = false) UUID propertyId) {
        List<PaymentDocumentResponse> docs = paymentDocumentService.listDocuments(
                TenantContext.currentUserId(), TenantContext.currentRole(), propertyId);
        return ResponseEntity.ok(ApiResponse.success(docs));
    }

    @GetMapping("/by-payment/{paymentId}")
    @Operation(summary = "List generated PDF documents for a verified payment")
    public ResponseEntity<ApiResponse<List<PaymentDocumentResponse>>> listForPayment(@PathVariable UUID paymentId) {
        List<PaymentDocumentResponse> docs = paymentDocumentService.listDocumentsForPayment(
                paymentId, TenantContext.currentUserId(), TenantContext.currentRole());
        return ResponseEntity.ok(ApiResponse.success(docs));
    }

    @GetMapping("/by-order/{orderId}")
    @Operation(summary = "List generated PDF documents for a verified Easebuzz gateway order")
    public ResponseEntity<ApiResponse<List<PaymentDocumentResponse>>> listForOrder(@PathVariable UUID orderId) {
        List<PaymentDocumentResponse> docs = paymentDocumentService.listDocumentsForGatewayOrder(
                orderId, TenantContext.currentUserId(), TenantContext.currentRole());
        return ResponseEntity.ok(ApiResponse.success(docs));
    }

    @GetMapping("/{documentId}")
    @Operation(summary = "Get metadata for a stored post-payment PDF document")
    public ResponseEntity<ApiResponse<PaymentDocumentResponse>> getDocument(@PathVariable UUID documentId) {
        PaymentDocumentResponse doc = paymentDocumentService.getScopedDocumentMetadata(
                documentId, TenantContext.currentUserId(), TenantContext.currentRole());
        return ResponseEntity.ok(ApiResponse.success(doc));
    }

    @GetMapping(value = "/{documentId}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    @Operation(summary = "View or download a verified post-payment PDF document by document ID")
    public ResponseEntity<byte[]> downloadDocumentPdf(
            @PathVariable UUID documentId,
            @RequestParam(defaultValue = "false") boolean inline) {
        PaymentDocumentService.PdfDownloadResult res = paymentDocumentService.downloadDocumentById(
                documentId, TenantContext.currentUserId(), TenantContext.currentRole());
        return pdfResponse(res, inline);
    }

    @PostMapping("/retry-pending")
    @PreAuthorize("hasRole('OWNER')")
    @Operation(summary = "Retry generation for any verified owner payments missing stored PDF documents")
    public ResponseEntity<ApiResponse<Map<String, Integer>>> retryPendingDocuments() {
        int recovered = paymentDocumentService.retryMissingDocumentsForOwner(TenantContext.currentUserId());
        return ResponseEntity.ok(ApiResponse.success(Map.of("recoveredCount", recovered),
                "Document retry pass complete"));
    }

    public static ResponseEntity<byte[]> pdfResponse(
            PaymentDocumentService.PdfDownloadResult result, boolean inline) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(result.filename())
                .build();
        headers.setContentDisposition(disposition);
        return ResponseEntity.ok().headers(headers).body(result.bytes());
    }
}
