package com.pgmanagement.saas.modules.payment.controller;

import com.pgmanagement.saas.modules.payment.service.PaymentDocumentService;
import com.pgmanagement.saas.shared.security.TenantContext;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import java.util.UUID;

@RestController
@RequestMapping("/payments/gateway")
@RequiredArgsConstructor
public class HistoricalPaymentController {

    private final PaymentDocumentService paymentDocumentService;
    @GetMapping(value = "/orders/{orderId}/receipt/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    @Operation(summary = "View or download official PDF rent receipt for a confirmed gateway payment")
    public ResponseEntity<byte[]> downloadOrderReceiptPdf(
            @PathVariable UUID orderId,
            @RequestParam(defaultValue = "false") boolean inline) {
        PaymentDocumentService.PdfDownloadResult res = paymentDocumentService.downloadReceiptPdfForGatewayOrder(
                orderId, TenantContext.currentUserId(), TenantContext.currentRole());
        return PaymentDocumentController.pdfResponse(res, inline);
    }

    @GetMapping(value = "/orders/{orderId}/invoice/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    @Operation(summary = "View or download official PDF paid rent invoice for a confirmed gateway payment")
    public ResponseEntity<byte[]> downloadOrderInvoicePdf(
            @PathVariable UUID orderId,
            @RequestParam(defaultValue = "false") boolean inline) {
        PaymentDocumentService.PdfDownloadResult res = paymentDocumentService.downloadPaidInvoicePdfForGatewayOrder(
                orderId, TenantContext.currentUserId(), TenantContext.currentRole());
        return PaymentDocumentController.pdfResponse(res, inline);
    }

}
