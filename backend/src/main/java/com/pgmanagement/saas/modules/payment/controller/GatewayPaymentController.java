package com.pgmanagement.saas.modules.payment.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.payment.dto.request.CreateGatewayOrderRequest;
import com.pgmanagement.saas.modules.payment.dto.request.GatewayOrderReturnRequest;
import com.pgmanagement.saas.modules.payment.dto.request.InitiateRefundRequest;
import com.pgmanagement.saas.modules.payment.dto.response.GatewayPaymentSummaryResponse;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentOrderResponse;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentReceiptResponse;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentRefundResponse;
import com.pgmanagement.saas.modules.payment.service.GatewayPaymentService;
import com.pgmanagement.saas.modules.payment.service.PaymentDocumentService;
import com.pgmanagement.saas.shared.dto.ApiResponse;
import com.pgmanagement.saas.shared.security.TenantContext;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/payments/gateway")
@RequiredArgsConstructor
@Tag(name = "Gateway Payments (Easebuzz)", description = "Easebuzz payment initiation, status verification, signed webhooks, refunds, and Slices reconciliation")
public class GatewayPaymentController {

    private final GatewayPaymentService gatewayPaymentService;
    private final PaymentDocumentService paymentDocumentService;
    private final ObjectMapper objectMapper;

    @GetMapping("/resident/summary/{invoiceId}")
    @PreAuthorize("hasRole('RESIDENT')")
    @Operation(summary = "Get locked rent payment summary and available Easebuzz payment methods")
    public ResponseEntity<ApiResponse<GatewayPaymentSummaryResponse>> getResidentPaymentSummary(
            @PathVariable UUID invoiceId) {
        GatewayPaymentSummaryResponse summary = gatewayPaymentService.getResidentPaymentSummary(
                invoiceId, TenantContext.currentUserId());
        return ResponseEntity.ok(ApiResponse.success(summary));
    }

    @PostMapping("/orders")
    @PreAuthorize("hasRole('RESIDENT')")
    @Operation(summary = "Create an idempotent gateway order and initiate Easebuzz checkout")
    public ResponseEntity<ApiResponse<PaymentOrderResponse>> createOrder(
            @Valid @RequestBody CreateGatewayOrderRequest request) {
        PaymentOrderResponse created = gatewayPaymentService.createAndInitiateOrder(
                TenantContext.currentUserId(), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success(created, "Payment order initiated"));
    }

    @PostMapping("/orders/{orderId}/return")
    @PreAuthorize("hasRole('RESIDENT')")
    @Operation(summary = "Notify backend on return from UPI/browser checkout; never marks success without backend verification")
    public ResponseEntity<ApiResponse<PaymentOrderResponse>> handleClientReturn(
            @PathVariable UUID orderId,
            @Valid @RequestBody GatewayOrderReturnRequest request) {
        PaymentOrderResponse updated = gatewayPaymentService.handleClientReturn(
                orderId, TenantContext.currentUserId(), request);
        return ResponseEntity.ok(ApiResponse.success(updated));
    }

    @GetMapping("/orders")
    @Operation(summary = "List gateway payment orders scoped to authenticated resident or owner")
    public ResponseEntity<ApiResponse<List<PaymentOrderResponse>>> listOrders(@RequestParam(required = false) UUID propertyId) {
        List<PaymentOrderResponse> orders = gatewayPaymentService.listOrders(
                TenantContext.currentUserId(), TenantContext.currentRole(), propertyId);
        return ResponseEntity.ok(ApiResponse.success(orders));
    }

    @GetMapping("/orders/{orderId}")
    @Operation(summary = "Get authoritative payment order status (optionally sync with Easebuzz)")
    public ResponseEntity<ApiResponse<PaymentOrderResponse>> getOrder(
            @PathVariable UUID orderId,
            @RequestParam(defaultValue = "true") boolean sync) {
        PaymentOrderResponse order = gatewayPaymentService.getOrderStatusAndSync(
                orderId, TenantContext.currentUserId(), TenantContext.currentRole(), sync);
        return ResponseEntity.ok(ApiResponse.success(order));
    }

    @PostMapping("/orders/{orderId}/sync")
    @Operation(summary = "Explicitly verify and reconcile order status against Easebuzz server-to-server API")
    public ResponseEntity<ApiResponse<PaymentOrderResponse>> syncOrder(@PathVariable UUID orderId) {
        PaymentOrderResponse order = gatewayPaymentService.getOrderStatusAndSync(
                orderId, TenantContext.currentUserId(), TenantContext.currentRole(), true);
        return ResponseEntity.ok(ApiResponse.success(order));
    }

    @GetMapping("/orders/{orderId}/receipt")
    @Operation(summary = "Get structured rent receipt for a confirmed gateway payment")
    public ResponseEntity<ApiResponse<PaymentReceiptResponse>> getOrderReceipt(@PathVariable UUID orderId) {
        PaymentReceiptResponse receipt = gatewayPaymentService.getOrderReceipt(
                orderId, TenantContext.currentUserId(), TenantContext.currentRole());
        return ResponseEntity.ok(ApiResponse.success(receipt));
    }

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

    @PostMapping("/orders/{orderId}/refund")
    @PreAuthorize("hasRole('OWNER')")
    @Operation(summary = "Initiate full or partial Easebuzz refund for an owned confirmed payment")
    public ResponseEntity<ApiResponse<PaymentRefundResponse>> initiateRefund(
            @PathVariable UUID orderId,
            @Valid @RequestBody InitiateRefundRequest request) {
        PaymentRefundResponse refund = gatewayPaymentService.initiateRefund(
                orderId, TenantContext.currentUserId(), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success(refund, "Refund initiated"));
    }

    @GetMapping("/orders/{orderId}/refunds")
    @Operation(summary = "List refunds for a gateway payment order scoped to resident or owner")
    public ResponseEntity<ApiResponse<List<PaymentRefundResponse>>> listRefunds(@PathVariable UUID orderId) {
        List<PaymentRefundResponse> refunds = gatewayPaymentService.listRefunds(
                orderId, TenantContext.currentUserId(), TenantContext.currentRole());
        return ResponseEntity.ok(ApiResponse.success(refunds));
    }

    @PostMapping("/reconcile")
    @PreAuthorize("hasRole('OWNER')")
    @Operation(summary = "Reconcile pending gateway orders and Easebuzz settlement status for authenticated owner")
    public ResponseEntity<ApiResponse<List<PaymentOrderResponse>>> reconcileOwnerOrders() {
        List<PaymentOrderResponse> orders = gatewayPaymentService.reconcileOwnerOrders(
                TenantContext.currentUserId());
        return ResponseEntity.ok(ApiResponse.success(orders, "Gateway reconciliation complete"));
    }

    @PostMapping("/webhooks/easebuzz")
    @Operation(summary = "Signed server-to-server Easebuzz payment/refund/settlement webhook receiver")
    public ResponseEntity<ApiResponse<Map<String, String>>> handleEasebuzzWebhook(HttpServletRequest request)
            throws IOException {
        ParsedPayload parsed = extractPayload(request);
        String outcome = gatewayPaymentService.processEasebuzzWebhook(
                parsed.params(), parsed.rawBody(), "PAYMENT_WEBHOOK");
        return ResponseEntity.ok(ApiResponse.success(Map.of("status", outcome)));
    }

    @RequestMapping(
            value = "/callback/easebuzz/{outcome}",
            method = {RequestMethod.POST, RequestMethod.GET},
            produces = MediaType.TEXT_HTML_VALUE
    )
    @Operation(summary = "Easebuzz checkout surl/furl callback handler returning user to GrihaSutra app")
    public ResponseEntity<String> handleCheckoutCallback(
            @PathVariable String outcome,
            HttpServletRequest request) throws IOException {
        ParsedPayload parsed = extractPayload(request);
        String txnid = parsed.params().getOrDefault("txnid", "");
        String orderId = parsed.params().getOrDefault("udf1", "");
        String statusParam = parsed.params().getOrDefault("status", outcome);

        if (parsed.params().containsKey("hash") && parsed.params().containsKey("txnid")) {
            try {
                gatewayPaymentService.processEasebuzzWebhook(parsed.params(), parsed.rawBody(), "CALLBACK_RETURN");
            } catch (RuntimeException ignored) {
                // Invalid or unverified callback never breaks return redirect; app polls backend for authoritative truth
            }
        }

        String deepLink = "com.pgmanagement.saas://payment-callback?orderId=" + urlEnc(orderId)
                + "&txnId=" + urlEnc(txnid)
                + "&outcome=" + urlEnc(statusParam);

        String safeDeepLink = HtmlUtils.htmlEscape(deepLink);
        String jsDeepLink = deepLink
                .replace("\\", "\\\\")
                .replace("'", "\\'")
                .replace("<", "\\u003c");
        String html = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"UTF-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                + "<title>Returning to GrihaSutra</title>"
                + "<style>body{font-family:Arial,sans-serif;background:#EAF6FF;color:#142B4A;text-align:center;padding:36px;}"
                + ".card{max-width:420px;margin:0 auto;background:#fff;border-radius:12px;padding:24px;border:1px solid #142B4A;}"
                + ".btn{display:inline-block;margin-top:16px;background:#FF8C42;color:#142B4A;font-weight:700;"
                + "padding:12px 20px;border-radius:8px;text-decoration:none;}</style></head><body>"
                + "<div class=\"card\"><h2>Verifying Payment...</h2>"
                + "<p>Returning to GrihaSutra to confirm payment status with the server.</p>"
                + "<a class=\"btn\" href=\"" + safeDeepLink + "\">Return to GrihaSutra</a></div>"
                + "<script>try{window.location.replace('" + jsDeepLink + "');}catch(e){}</script>"
                + "</body></html>";
        return ResponseEntity.ok().contentType(MediaType.TEXT_HTML).body(html);
    }

    private ParsedPayload extractPayload(HttpServletRequest request) throws IOException {
        Map<String, String> params = new LinkedHashMap<>();
        request.getParameterMap().forEach((key, values) -> {
            if (key != null && values != null && values.length > 0) {
                params.put(key, values[0]);
            }
        });

        String rawBody = "";
        String contentType = request.getContentType();
        if (params.isEmpty() && contentType != null && contentType.toLowerCase().contains("application/json")) {
            byte[] bytes = request.getInputStream().readAllBytes();
            rawBody = new String(bytes, StandardCharsets.UTF_8);
            if (!rawBody.isBlank()) {
                Map<String, Object> jsonMap = objectMapper.readValue(rawBody, new TypeReference<>() {});
                jsonMap.forEach((k, v) -> params.put(k, v == null ? "" : String.valueOf(v)));
            }
        } else if (!params.isEmpty()) {
            rawBody = objectMapper.writeValueAsString(params);
        }
        return new ParsedPayload(params, rawBody);
    }

    private String urlEnc(String val) {
        return URLEncoder.encode(val == null ? "" : val, StandardCharsets.UTF_8);
    }

    private record ParsedPayload(Map<String, String> params, String rawBody) {
    }
}
