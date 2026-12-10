package com.pgmanagement.saas.modules.payment.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentMethod;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.GatewaySettlementStatus;
import com.pgmanagement.saas.modules.payment.entity.RefundStatus;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Easebuzz Payment Gateway + Slices integration adapter.
 * Implements official initiateLink, seamless UPI intent (when enabled),
 * transaction/v2.1/retrieve, reverse SHA-512 webhook verification,
 * refund/v2/initiate, and payout/settlement query.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class EasebuzzGatewayAdapter implements PaymentGatewayProvider {

    public static final String PROVIDER_CODE = "EASEBUZZ";

    private final PaymentGatewayProperties properties;
    private final EasebuzzHttpClient httpClient;
    private final ObjectMapper objectMapper;

    @Override
    public String providerCode() {
        return PROVIDER_CODE;
    }

    @Override
    public List<GatewayPaymentMethod> supportedMethods() {
        return List.of(
                GatewayPaymentMethod.UPI,
                GatewayPaymentMethod.DEBIT_CARD,
                GatewayPaymentMethod.CREDIT_CARD,
                GatewayPaymentMethod.NET_BANKING
        );
    }

    @Override
    public boolean isConfigured() {
        return properties.getEasebuzz().isConfigured();
    }

    @Override
    public boolean isSlicesMarketplaceEnabled() {
        return properties.getEasebuzz().isSlicesEnabled();
    }

    @Override
    public GatewayInitiationResult initiatePayment(GatewayInitiationCommand command) {
        PaymentGatewayProperties.Easebuzz cfg = properties.getEasebuzz();
        if (!cfg.isConfigured()) {
            throw new ServiceUnavailableException(
                    "Easebuzz sandbox/production credentials (EASEBUZZ_KEY, EASEBUZZ_SALT) are not configured on the backend");
        }

        boolean trySeamless = command.selectedMethod() == GatewayPaymentMethod.UPI && cfg.isSeamlessUpiEnabled();
        String amountStr = formatAmount(command.amountRupees());
        Map<String, String> params = buildInitiateParams(command, cfg, amountStr, trySeamless);

        String initiateUrl = cfg.resolvePayBaseUrl() + "/payment/initiateLink";
        String rawResponse = httpClient.postForm(initiateUrl, params);
        JsonNode json = parseJsonSafe(rawResponse, "Easebuzz initiateLink");

        int statusFlag = json.path("status").asInt(0);
        if (statusFlag != 1 && trySeamless) {
            log.info("Easebuzz seamless UPI initiation returned status=0 for txnid={}; falling back to hosted checkout",
                    command.merchantTxnId());
            params = buildInitiateParams(command, cfg, amountStr, false);
            rawResponse = httpClient.postForm(initiateUrl, params);
            json = parseJsonSafe(rawResponse, "Easebuzz initiateLink fallback");
            statusFlag = json.path("status").asInt(0);
            trySeamless = false;
        }

        if (statusFlag != 1) {
            String errDesc = firstNonBlank(
                    json.path("error_desc").asText(null),
                    json.path("data").asText(null),
                    json.path("message").asText(null),
                    "Easebuzz rejected payment initiation");
            throw new BadRequestException("Gateway initiation failed: " + errDesc);
        }

        String accessKey = json.path("data").asText("");
        if (accessKey.isBlank()) {
            throw new ServiceUnavailableException("Easebuzz initiateLink returned an empty access_key");
        }

        String checkoutUrl = cfg.resolvePayBaseUrl() + "/pay/" + accessKey;
        String upiIntentUrl = null;
        if (trySeamless) {
            upiIntentUrl = requestSeamlessUpiIntent(cfg, accessKey, command.merchantTxnId());
        }

        return new GatewayInitiationResult(
                PROVIDER_CODE,
                accessKey,
                checkoutUrl,
                upiIntentUrl,
                "1",
                "Initiated"
        );
    }

    @Override
    public GatewayTransactionResult retrieveTransaction(String merchantTxnId) {
        PaymentGatewayProperties.Easebuzz cfg = properties.getEasebuzz();
        if (!cfg.isConfigured()) {
            throw new ServiceUnavailableException("Easebuzz credentials are not configured");
        }

        String hash = EasebuzzHashUtil.generateRetrieveHash(cfg.getKey(), merchantTxnId, cfg.getSalt());
        Map<String, String> params = new LinkedHashMap<>();
        params.put("key", cfg.getKey());
        params.put("txnid", merchantTxnId);
        params.put("hash", hash);

        String url = cfg.resolveDashboardBaseUrl() + "/transaction/v2.1/retrieve";
        String rawResponse = httpClient.postForm(url, params);
        JsonNode json = parseJsonSafe(rawResponse, "Easebuzz transaction retrieve");

        JsonNode txnNode = extractTransactionNode(json, merchantTxnId);
        if (txnNode == null || txnNode.isMissingNode() || txnNode.isNull()) {
            return new GatewayTransactionResult(
                    false, merchantTxnId, null, null, null, null,
                    GatewayPaymentStatus.PROCESSING, "NOT_FOUND", null, null,
                    GatewaySettlementStatus.PENDING, null
            );
        }

        String rawStatus = textOrNull(txnNode, "status");
        GatewayPaymentStatus mappedStatus = mapEasebuzzStatus(rawStatus);
        BigDecimal amount = parseBigDecimalOrNull(textOrNull(txnNode, "amount"));
        String easepayId = textOrNull(txnNode, "easepayid");
        String bankRef = textOrNull(txnNode, "bank_ref_num");
        String mode = textOrNull(txnNode, "mode");
        String errMsg = firstNonBlank(
                textOrNull(txnNode, "error_Message"),
                textOrNull(txnNode, "error_message"),
                textOrNull(txnNode, "msg")
        );
        String settlementStatusRaw = textOrNull(txnNode, "settlement_status");
        String settlementRef = textOrNull(txnNode, "settlement_utr");
        GatewaySettlementStatus settlementStatus = mapSettlementStatus(settlementStatusRaw, mappedStatus);

        return new GatewayTransactionResult(
                true,
                textOrNull(txnNode, "txnid"),
                easepayId,
                bankRef,
                amount,
                mode,
                mappedStatus,
                rawStatus,
                errMsg,
                mappedStatus == GatewayPaymentStatus.SUCCESS ? Instant.now() : null,
                settlementStatus,
                settlementRef
        );
    }

    @Override
    public GatewayWebhookPayload parseAndVerifyWebhook(Map<String, String> params, String rawBody) {
        PaymentGatewayProperties.Easebuzz cfg = properties.getEasebuzz();
        boolean valid = EasebuzzHashUtil.verifyReverseHash(params, cfg.getSalt(), cfg.getKey());

        String rawStatus = params.get("status");
        GatewayPaymentStatus mappedStatus = mapEasebuzzStatus(rawStatus);
        BigDecimal amount = parseBigDecimalOrNull(params.get("amount"));
        String settlementRef = firstNonBlank(params.get("settlement_utr"), params.get("payout_utr"));
        GatewaySettlementStatus settlementStatus = mapSettlementStatus(params.get("settlement_status"), mappedStatus);

        return new GatewayWebhookPayload(
                valid,
                params.get("key"),
                params.get("txnid"),
                params.get("easepayid"),
                params.get("bank_ref_num"),
                amount,
                params.get("mode"),
                mappedStatus,
                rawStatus,
                firstNonBlank(params.get("error_Message"), params.get("error_message"), params.get("error")),
                settlementRef,
                settlementStatus,
                params.get("udf1"),
                params.get("udf2"),
                params.get("udf3")
        );
    }

    @Override
    public GatewayRefundResult initiateRefund(GatewayRefundCommand command) {
        PaymentGatewayProperties.Easebuzz cfg = properties.getEasebuzz();
        if (!cfg.isConfigured()) {
            throw new ServiceUnavailableException("Easebuzz credentials are not configured");
        }
        if (command.providerPaymentId() == null || command.providerPaymentId().isBlank()) {
            throw new BadRequestException("Cannot initiate gateway refund without Easebuzz payment reference (easepayid)");
        }

        String refundAmountStr = formatAmount(command.refundAmountRupees());
        String hash = EasebuzzHashUtil.generateRefundV2Hash(
                cfg.getKey(),
                command.merchantRefundId(),
                command.providerPaymentId(),
                refundAmountStr,
                cfg.getSalt()
        );

        Map<String, String> params = new LinkedHashMap<>();
        params.put("key", cfg.getKey());
        params.put("merchant_refund_id", command.merchantRefundId());
        params.put("easebuzz_id", command.providerPaymentId());
        params.put("refund_amount", refundAmountStr);
        if (command.merchantTxnId() != null) {
            params.put("txnid", command.merchantTxnId());
        }
        if (command.reason() != null && !command.reason().isBlank()) {
            params.put("reason", command.reason());
        }
        params.put("hash", hash);

        String url = cfg.resolveDashboardBaseUrl() + "/refund/v2/initiate";
        String rawResponse = httpClient.postForm(url, params);
        JsonNode json = parseJsonSafe(rawResponse, "Easebuzz refund v2 initiate");

        boolean ok = switch (json.path("status").asText("").toLowerCase(Locale.ROOT)) {
            case "true", "1" -> true;
            case "false", "0" -> false;
            default -> throw new ServiceUnavailableException("Easebuzz refund acknowledgement could not be verified");
        };
        String refundId = firstNonBlank(
                textOrNull(json, "refund_id"),
                textOrNull(json.path("data"), "refund_id"),
                textOrNull(json.path("msg"), "refund_id")
        );
        String msg = firstNonBlank(
                textOrNull(json, "reason"),
                textOrNull(json, "message"),
                textOrNull(json, "msg"),
                ok ? "Refund initiated with Easebuzz" : "Refund rejected by Easebuzz"
        );

        RefundStatus status = ok ? RefundStatus.PROCESSING : RefundStatus.FAILED;
        String rawRefundStatus = firstNonBlank(
                textOrNull(json, "refund_status"),
                textOrNull(json.path("data"), "refund_status")
        );
        if (ok && rawRefundStatus != null && "refunded".equalsIgnoreCase(rawRefundStatus.trim())) {
            status = RefundStatus.SUCCESS;
        }

        return new GatewayRefundResult(ok, refundId, status, msg, rawResponse);
    }

    @Override
    public GatewayRefundVerification retrieveRefund(String providerPaymentId, String merchantRefundId) {
        PaymentGatewayProperties.Easebuzz cfg = properties.getEasebuzz();
        Map<String, String> params = Map.of(
                "key", cfg.getKey(), "easebuzz_id", providerPaymentId,
                "merchant_refund_id", merchantRefundId,
                "hash", EasebuzzHashUtil.generateRetrieveHash(cfg.getKey(), providerPaymentId, cfg.getSalt())
        );
        String response = httpClient.postForm(cfg.resolveDashboardBaseUrl() + "/refund/v1/retrieve", params);
        JsonNode json = parseJsonSafe(response, "Easebuzz refund status");
        if (!json.path("status").asBoolean(false) && json.path("status").asInt(0) != 1) {
            return null;
        }
        JsonNode data = json.path("data");
        JsonNode refunds = json.path("refunds");
        if (refunds.isMissingNode()) {
            refunds = data.isArray() ? data : data.path("refunds");
        }
        if (refunds.isMissingNode()) {
            refunds = json.path("msg");
            if (refunds.isObject()) {
                refunds = refunds.path("refunds");
            }
        }
        for (JsonNode refund : refunds) {
            if (!merchantRefundId.equals(textOrNull(refund, "merchant_refund_id"))) {
                continue;
            }
            String rawStatus = textOrNull(refund, "refund_status");
            RefundStatus status = switch (rawStatus == null ? "" : rawStatus.toLowerCase(Locale.ROOT)) {
                case "refunded" -> RefundStatus.SUCCESS;
                case "failed", "rejected", "cancelled" -> RefundStatus.FAILED;
                default -> RefundStatus.PROCESSING;
            };
            return new GatewayRefundVerification(textOrNull(refund, "refund_id"), status,
                    parseBigDecimalOrNull(textOrNull(refund, "refund_amount")), response);
        }
        return null;
    }

    @Override
    public GatewaySettlementResult fetchSettlements(LocalDate startDate, LocalDate endDate) {
        PaymentGatewayProperties.Easebuzz cfg = properties.getEasebuzz();
        if (!cfg.isConfigured()) {
            return new GatewaySettlementResult(false, "Easebuzz credentials not configured", List.of());
        }

        String startStr = startDate.toString();
        String endStr = endDate.toString();
        String hash = EasebuzzHashUtil.generateSettlementHash(cfg.getKey(), startStr, endStr, cfg.getSalt());

        Map<String, String> params = new LinkedHashMap<>();
        params.put("key", cfg.getKey());
        params.put("merchant_key", cfg.getKey());
        params.put("start_date", startStr);
        params.put("end_date", endStr);
        params.put("hash", hash);

        try {
            String url = cfg.resolveDashboardBaseUrl() + "/payout/v1/retrieve";
            String rawResponse = httpClient.postForm(url, params);
            JsonNode json = parseJsonSafe(rawResponse, "Easebuzz payout retrieve");
            if (!json.path("status").asBoolean(false) && json.path("status").asInt(0) != 1) {
                return new GatewaySettlementResult(false,
                        firstNonBlank(textOrNull(json, "message"), textOrNull(json, "msg"), "Settlement API unavailable"),
                        List.of());
            }

            List<GatewaySettlementItem> items = new ArrayList<>();
            JsonNode dataNode = json.has("data") ? json.get("data") : json.get("msg");
            if (dataNode != null && dataNode.isArray()) {
                for (JsonNode entry : dataNode) {
                    String txnId = textOrNull(entry, "txnid");
                    String easepayId = textOrNull(entry, "easepayid");
                    String utr = firstNonBlank(textOrNull(entry, "bank_transaction_id"), textOrNull(entry, "utr"), textOrNull(entry, "settlement_utr"));
                    String st = textOrNull(entry, "status");
                    GatewaySettlementStatus mapped = (st != null && st.toLowerCase(Locale.ROOT).contains("settled"))
                            ? GatewaySettlementStatus.SETTLED
                            : GatewaySettlementStatus.IN_PROGRESS;
                    items.add(new GatewaySettlementItem(txnId, easepayId, utr, mapped,
                            mapped == GatewaySettlementStatus.SETTLED ? Instant.now() : null));
                }
            }
            return new GatewaySettlementResult(true, "Settlements retrieved", items);
        } catch (RuntimeException ex) {
            log.warn("Easebuzz settlement retrieval unavailable: {}", ex.getMessage());
            return new GatewaySettlementResult(false, ex.getMessage(), List.of());
        }
    }

    private Map<String, String> buildInitiateParams(
            GatewayInitiationCommand command,
            PaymentGatewayProperties.Easebuzz cfg,
            String amountStr,
            boolean seamless) {
        String udf1 = safe(command.udf1());
        String udf2 = safe(command.udf2());
        String udf3 = safe(command.udf3());
        String udf4 = safe(command.udf4());
        String udf5 = safe(command.udf5());

        String hash = EasebuzzHashUtil.generateInitiateHash(
                cfg.getKey(),
                command.merchantTxnId(),
                amountStr,
                command.productInfo(),
                command.customerName(),
                command.customerEmail(),
                udf1, udf2, udf3, udf4, udf5,
                "", "", "", "", "",
                cfg.getSalt()
        );

        Map<String, String> params = new LinkedHashMap<>();
        params.put("key", cfg.getKey());
        params.put("txnid", command.merchantTxnId());
        params.put("amount", amountStr);
        params.put("productinfo", command.productInfo());
        params.put("firstname", command.customerName());
        params.put("phone", command.customerPhone());
        params.put("email", command.customerEmail());
        params.put("surl", command.successUrl());
        params.put("furl", command.failureUrl());
        params.put("hash", hash);
        params.put("udf1", udf1);
        params.put("udf2", udf2);
        params.put("udf3", udf3);
        params.put("udf4", udf4);
        params.put("udf5", udf5);
        params.put("show_payment_mode", command.selectedMethod().toEasebuzzPaymentMode());

        if (seamless) {
            params.put("request_flow", "SEAMLESS");
        }
        if (cfg.isSubMerchantEnabled() && command.subMerchantId() != null && !command.subMerchantId().isBlank()) {
            params.put("sub_merchant_id", command.subMerchantId().trim());
        }
        if (cfg.isSlicesEnabled() && command.splitPaymentsJson() != null && !command.splitPaymentsJson().isBlank()) {
            params.put("split_payments", command.splitPaymentsJson());
        }
        return params;
    }

    private String requestSeamlessUpiIntent(PaymentGatewayProperties.Easebuzz cfg, String accessKey, String txnid) {
        try {
            Map<String, String> seamlessParams = new LinkedHashMap<>();
            seamlessParams.put("access_key", accessKey);
            seamlessParams.put("payment_mode", "UPI");
            seamlessParams.put("upi_qr", "true");
            seamlessParams.put("request_mode", "SUVA");

            String url = cfg.resolvePayBaseUrl() + "/initiate_seamless_payment/";
            String raw = httpClient.postForm(url, seamlessParams);
            JsonNode json = parseJsonSafe(raw, "Easebuzz seamless UPI");
            boolean ok = json.path("status").asBoolean(false) || json.path("status").asInt(0) == 1;
            String qrLink = firstNonBlank(textOrNull(json, "qr_link"), textOrNull(json.path("data"), "qr_link"));
            if (ok && qrLink != null && qrLink.startsWith("upi://")) {
                return qrLink;
            }
        } catch (RuntimeException ex) {
            log.warn("Easebuzz seamless UPI qr_link failed for txnid={}: {}", txnid, ex.getMessage());
        }
        return null;
    }

    private JsonNode extractTransactionNode(JsonNode json, String merchantTxnId) {
        for (String field : List.of("msg", "data")) {
            JsonNode rows = json.path(field);
            if (rows.isObject() && merchantTxnId.equals(textOrNull(rows, "txnid"))) {
                return rows;
            }
            if (rows.isArray()) {
                for (JsonNode row : rows) {
                    if (merchantTxnId.equals(textOrNull(row, "txnid"))) {
                        return row;
                    }
                }
            }
        }
        return null;
    }

    public GatewayPaymentStatus mapEasebuzzStatus(String rawStatus) {
        if (rawStatus == null || rawStatus.isBlank()) {
            return GatewayPaymentStatus.PROCESSING;
        }
        String norm = rawStatus.trim().toLowerCase(Locale.ROOT);
        return switch (norm) {
            case "success", "captured", "completed" -> GatewayPaymentStatus.SUCCESS;
            case "usercancelled", "cancelled", "canceled", "expired", "payment_link_expired" -> GatewayPaymentStatus.CANCELLED;
            case "failure", "failed", "dropped", "bounced", "auto_refunded" -> GatewayPaymentStatus.FAILED;
            case "refunded" -> GatewayPaymentStatus.REFUNDED;
            case "partially_refunded" -> GatewayPaymentStatus.PARTIALLY_REFUNDED;
            default -> GatewayPaymentStatus.PROCESSING;
        };
    }

    private GatewaySettlementStatus mapSettlementStatus(String raw, GatewayPaymentStatus payStatus) {
        if (payStatus != GatewayPaymentStatus.SUCCESS && payStatus != GatewayPaymentStatus.PARTIALLY_REFUNDED) {
            return GatewaySettlementStatus.NOT_APPLICABLE;
        }
        if (raw == null || raw.isBlank()) {
            return GatewaySettlementStatus.PENDING;
        }
        String norm = raw.trim().toLowerCase(Locale.ROOT);
        if (norm.contains("settled") || norm.contains("completed")) {
            return GatewaySettlementStatus.SETTLED;
        }
        if (norm.contains("fail")) {
            return GatewaySettlementStatus.FAILED;
        }
        if (norm.contains("process") || norm.contains("initiated")) {
            return GatewaySettlementStatus.IN_PROGRESS;
        }
        return GatewaySettlementStatus.PENDING;
    }

    private JsonNode parseJsonSafe(String raw, String opName) {
        if (raw == null || raw.isBlank()) {
            throw new ServiceUnavailableException(opName + " returned empty response");
        }
        try {
            return objectMapper.readTree(raw);
        } catch (Exception ex) {
            throw new ServiceUnavailableException(opName + " returned invalid JSON response");
        }
    }

    private String formatAmount(BigDecimal rupees) {
        if (rupees == null) {
            return "0.00";
        }
        return rupees.setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    private BigDecimal parseBigDecimalOrNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return new BigDecimal(value.trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private String textOrNull(JsonNode node, String field) {
        if (node == null || node.isMissingNode() || node.isNull()) {
            return null;
        }
        JsonNode val = node.get(field);
        if (val == null || val.isNull() || val.isMissingNode()) {
            return null;
        }
        String text = val.asText();
        return text == null || text.isBlank() ? null : text.trim();
    }

    private String firstNonBlank(String... candidates) {
        if (candidates == null) {
            return null;
        }
        for (String c : candidates) {
            if (c != null && !c.isBlank()) {
                return c.trim();
            }
        }
        return null;
    }

    private String safe(String val) {
        return val == null ? "" : val.trim();
    }
}
