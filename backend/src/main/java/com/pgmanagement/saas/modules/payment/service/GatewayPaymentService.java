package com.pgmanagement.saas.modules.payment.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.booking.entity.Booking;
import com.pgmanagement.saas.modules.booking.repository.BookingRepository;
import com.pgmanagement.saas.modules.invoice.dto.response.InvoiceItemResponse;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import com.pgmanagement.saas.modules.invoice.repository.InvoiceRepository;
import com.pgmanagement.saas.modules.invoice.service.InvoiceService;
import com.pgmanagement.saas.modules.notification.entity.NotificationType;
import com.pgmanagement.saas.modules.notification.service.AutomatedNotificationService;
import com.pgmanagement.saas.modules.notification.service.NotificationService;
import com.pgmanagement.saas.modules.owner.entity.GatewayKycStatus;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.dto.request.CreateGatewayOrderRequest;
import com.pgmanagement.saas.modules.payment.dto.request.GatewayOrderReturnRequest;
import com.pgmanagement.saas.modules.payment.dto.request.InitiateRefundRequest;
import com.pgmanagement.saas.modules.payment.dto.response.GatewayPaymentSummaryResponse;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentOrderResponse;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentReceiptResponse;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentRefundResponse;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentMethod;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.GatewaySettlementStatus;
import com.pgmanagement.saas.modules.payment.entity.Payment;
import com.pgmanagement.saas.modules.payment.entity.PaymentAuditLog;
import com.pgmanagement.saas.modules.payment.entity.PaymentMethod;
import com.pgmanagement.saas.modules.payment.entity.PaymentOrder;
import com.pgmanagement.saas.modules.payment.entity.PaymentRefund;
import com.pgmanagement.saas.modules.payment.entity.PaymentStatus;
import com.pgmanagement.saas.modules.payment.entity.PaymentWebhookEvent;
import com.pgmanagement.saas.modules.payment.entity.RefundStatus;
import com.pgmanagement.saas.modules.payment.gateway.PaymentGatewayProperties;
import com.pgmanagement.saas.modules.payment.gateway.PaymentGatewayProvider;
import com.pgmanagement.saas.modules.payment.repository.PaymentAuditLogRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentOrderRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentRefundRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentRepository;
import com.pgmanagement.saas.modules.payment.repository.PaymentWebhookEventRepository;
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
import com.pgmanagement.saas.shared.exception.ConflictException;
import com.pgmanagement.saas.shared.exception.ForbiddenException;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import com.pgmanagement.saas.shared.exception.UnauthorizedException;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class GatewayPaymentService {

    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");
    private static final String CALLBACK_SCHEME_PREFIX = "com.pgmanagement.saas://payment-callback";

    private final PaymentGatewayProvider gatewayProvider;
    private final PaymentGatewayProperties gatewayProperties;
    private final PaymentOrderRepository orderRepository;
    private final PaymentWebhookEventRepository webhookEventRepository;
    private final PaymentRefundRepository refundRepository;
    private final PaymentRepository paymentRepository;
    private final PaymentAuditLogRepository auditLogRepository;
    private final InvoiceRepository invoiceRepository;
    private final InvoiceService invoiceService;
    private final BookingRepository bookingRepository;
    private final PropertyRepository propertyRepository;
    private final RoomRepository roomRepository;
    private final BedRepository bedRepository;
    private final OwnerProfileRepository ownerProfileRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final AutomatedNotificationService automatedNotificationService;
    private final PaymentService paymentService;
    private final VerifiedPaymentService verifiedPaymentService;
    private final PaymentDocumentService paymentDocumentService;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public GatewayPaymentSummaryResponse getResidentPaymentSummary(UUID invoiceId, UUID residentId) {
        RentInvoice invoice = invoiceRepository.findByIdAndResidentId(invoiceId, residentId)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found for this resident"));

        Booking booking = bookingRepository.findById(invoice.getBookingId()).orElse(null);
        Property property = propertyRepository.findById(invoice.getPropertyId()).orElse(null);
        Room room = booking != null ? roomRepository.findById(booking.getRoomId()).orElse(null) : null;
        Bed bed = booking != null ? bedRepository.findById(booking.getBedId()).orElse(null) : null;
        OwnerProfile ownerProfile = ownerProfileRepository.findByUserId(invoice.getOwnerId()).orElse(null);
        User resident = userRepository.findById(residentId).orElse(null);
        List<InvoiceItemResponse> items = invoiceService.getInvoiceItems(invoice.getId());

        long basePaise = resolveInvoiceBasePaise(invoice);
        long addPaise = resolveInvoiceAddPaise(invoice);
        long penPaise = resolveInvoicePenaltyPaise(invoice);
        long totalPaise = resolveInvoiceTotalPaise(invoice);
        long paidPaise = resolveInvoicePaidPaise(invoice);
        long outstandingPaise = Math.max(0L, totalPaise - paidPaise);

        boolean ownerSplitConfigured = ownerProfile != null
                && ((ownerProfile.isGatewaySlicesEnabled() && ownerProfile.getGatewaySplitLabel() != null
                        && !ownerProfile.getGatewaySplitLabel().isBlank())
                    || (ownerProfile.getGatewaySubMerchantId() != null
                        && !ownerProfile.getGatewaySubMerchantId().isBlank()));

        return GatewayPaymentSummaryResponse.builder()
                .invoiceId(invoice.getId())
                .invoiceNumber(invoice.getInvoiceNumber())
                .billingMonth(invoice.getBillingMonth())
                .dueDate(invoice.getDueDate())
                .invoiceStatus(invoice.getStatus())
                .residentName(resident != null ? resident.getFullName() : "PG Resident")
                .residentPhone(resident != null ? resident.getPhone() : "-")
                .propertyName(property != null ? property.getName() : "PG Property")
                .floorNumber(room != null ? room.getFloorNumber() : 0)
                .roomNumber(room != null ? room.getRoomNumber() : "-")
                .bedCode(bed != null ? bed.getBedCode() : "-")
                .ownerBusinessName(ownerProfile != null ? ownerProfile.getBusinessName() : "PG Management")
                .rentAmountPaise(basePaise)
                .additionalChargesPaise(addPaise)
                .penaltyFeePaise(penPaise)
                .totalAmountPaise(totalPaise)
                .paidAmountPaise(paidPaise)
                .outstandingAmountPaise(outstandingPaise)
                .rentAmount(MoneyUtils.toRupees(basePaise))
                .additionalCharges(MoneyUtils.toRupees(addPaise))
                .penaltyFee(MoneyUtils.toRupees(penPaise))
                .totalAmount(MoneyUtils.toRupees(totalPaise))
                .paidAmount(MoneyUtils.toRupees(paidPaise))
                .outstandingAmount(MoneyUtils.toRupees(outstandingPaise))
                .currency(invoice.getCurrency())
                .items(items)
                .provider(gatewayProvider.providerCode())
                .gatewayConfigured(gatewayProvider.isConfigured())
                .slicesMarketplaceEnabled(gatewayProvider.isSlicesMarketplaceEnabled())
                .ownerSplitConfigured(ownerSplitConfigured)
                .seamlessUpiEnabled(gatewayProperties.getEasebuzz().isSeamlessUpiEnabled())
                .supportedMethods(gatewayProvider.supportedMethods())
                .paymentReferenceHint(invoice.getInvoiceNumber())
                .build();
    }

    @Transactional
    public PaymentOrderResponse createAndInitiateOrder(UUID residentId, CreateGatewayOrderRequest request) {
        String idempotencyKey = request.getIdempotencyKey().trim();
        Optional<PaymentOrder> existingByKey = orderRepository.findByIdempotencyKey(idempotencyKey);
        if (existingByKey.isPresent()) {
            PaymentOrder existing = existingByKey.get();
            if (!existing.getResidentId().equals(residentId)) {
                throw new ConflictException("Idempotency key belongs to a different resident");
            }
            return mapOrder(existing);
        }

        RentInvoice invoice = invoiceRepository.findByIdAndResidentId(request.getInvoiceId(), residentId)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found for this resident"));

        if (invoice.getStatus() == InvoiceStatus.PAID || invoice.getStatus() == InvoiceStatus.CANCELLED) {
            throw new BadRequestException("Invoice is already " + invoice.getStatus().name());
        }

        Booking booking = bookingRepository.findById(invoice.getBookingId())
                .orElseThrow(() -> new ResourceNotFoundException("Linked booking not found"));
        if (!booking.getResidentId().equals(residentId) || !booking.getOwnerId().equals(invoice.getOwnerId())) {
            throw new ForbiddenException("Booking ownership mismatch");
        }

        Property property = propertyRepository.findById(invoice.getPropertyId())
                .orElseThrow(() -> new ResourceNotFoundException("Linked property not found"));
        if (!property.getOwnerId().equals(invoice.getOwnerId())) {
            throw new ForbiddenException("Property ownership mismatch");
        }

        OwnerProfile ownerProfile = ownerProfileRepository.findByUserId(invoice.getOwnerId()).orElse(null);
        validateOwnerOnboarding(ownerProfile);

        // Reconcile any active non-terminal orders for this invoice before creating a new one
        List<PaymentOrder> openOrders = orderRepository.findAllByInvoiceIdAndStatusIn(
                invoice.getId(),
                EnumSet.of(GatewayPaymentStatus.CREATED, GatewayPaymentStatus.PENDING, GatewayPaymentStatus.PROCESSING)
        );
        for (PaymentOrder openOrder : openOrders) {
            if (gatewayProvider.isConfigured() && openOrder.getProviderAccessKey() != null) {
                try {
                    PaymentGatewayProvider.GatewayTransactionResult remote =
                            gatewayProvider.retrieveTransaction(openOrder.getMerchantTxnId());
                    if (remote.found() && remote.mappedStatus() == GatewayPaymentStatus.SUCCESS) {
                        applyGatewayOutcomeLocked(openOrder.getId(), remote.mappedStatus(), remote.providerPaymentId(),
                                remote.bankRefNum(), remote.amountRupees(), remote.providerMode(),
                                remote.errorMessage(), remote.settlementStatus(), remote.settlementReference(),
                                "AUTO_RECONCILED_BEFORE_RETRY");
                        throw new ConflictException("A previous payment for this invoice was already confirmed by the gateway");
                    }
                } catch (ConflictException ex) {
                    throw ex;
                } catch (RuntimeException ex) {
                    log.debug("Pre-check transaction retrieve skipped for txn={}: {}", openOrder.getMerchantTxnId(), ex.getMessage());
                }
            }
            if (openOrder.getStatus() == GatewayPaymentStatus.PROCESSING) {
                throw new ConflictException("A payment attempt for this invoice is currently processing. Please wait for verification.");
            }
            openOrder.setStatus(GatewayPaymentStatus.CANCELLED);
            openOrder.setSettlementStatus(GatewaySettlementStatus.NOT_APPLICABLE);
            openOrder.setFailureReason("Superseded by newer checkout attempt");
            orderRepository.save(openOrder);
        }

        // Re-read invoice after any reconciliation
        invoice = invoiceRepository.findByIdAndResidentId(request.getInvoiceId(), residentId)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found"));
        long outstandingPaise = Math.max(0L, resolveInvoiceTotalPaise(invoice) - resolveInvoicePaidPaise(invoice));
        if (outstandingPaise <= 0) {
            throw new ConflictException("No outstanding balance remains on this invoice");
        }

        User resident = userRepository.findById(residentId)
                .orElseThrow(() -> new ResourceNotFoundException("Resident user not found"));

        String splitLabel = ownerProfile != null ? trimOrNull(ownerProfile.getGatewaySplitLabel()) : null;
        String subMerchantId = ownerProfile != null ? trimOrNull(ownerProfile.getGatewaySubMerchantId()) : null;
        String splitJson = buildSlicesSplitJson(ownerProfile, outstandingPaise);

        String merchantTxnId = generateMerchantTxnId();
        PaymentOrder order = orderRepository.save(PaymentOrder.builder()
                .ownerId(invoice.getOwnerId())
                .propertyId(invoice.getPropertyId())
                .bookingId(invoice.getBookingId())
                .residentId(residentId)
                .invoiceId(invoice.getId())
                .idempotencyKey(idempotencyKey)
                .merchantTxnId(merchantTxnId)
                .provider(gatewayProvider.providerCode())
                .selectedMethod(request.getPaymentMethod())
                .upiApp(trimOrNull(request.getUpiApp()))
                .amountPaise(outstandingPaise)
                .currency("INR")
                .status(GatewayPaymentStatus.CREATED)
                .settlementStatus(GatewaySettlementStatus.PENDING)
                .splitLabel(splitLabel)
                .subMerchantId(subMerchantId)
                .splitPayload(splitJson)
                .expiresAt(Instant.now().plus(15, ChronoUnit.MINUTES))
                .build());

        String callbackBase = trimTrailingSlash(gatewayProperties.getPublicCallbackBaseUrl());
        String surl = callbackBase + "/payments/gateway/callback/easebuzz/success";
        String furl = callbackBase + "/payments/gateway/callback/easebuzz/failure";

        String customerEmail = (resident.getEmail() != null && !resident.getEmail().isBlank())
                ? resident.getEmail().trim()
                : ("resident." + resident.getId().toString().substring(0, 8) + "@grihasutra.in");
        String customerPhone = normalizeIndianPhoneForGateway(resident.getPhone());
        String productInfo = ("GrihaSutra Rent " + invoice.getInvoiceNumber()).replaceAll("[^a-zA-Z0-9 _-]", "");
        String firstName = (resident.getFullName() != null && !resident.getFullName().isBlank())
                ? resident.getFullName().trim().replaceAll("[^a-zA-Z0-9 ._-]", "")
                : "Resident";

        PaymentGatewayProvider.GatewayInitiationResult initResult = gatewayProvider.initiatePayment(
                new PaymentGatewayProvider.GatewayInitiationCommand(
                        merchantTxnId,
                        MoneyUtils.toRupees(outstandingPaise).setScale(2, RoundingMode.HALF_UP),
                        productInfo,
                        firstName,
                        customerEmail,
                        customerPhone,
                        surl,
                        furl,
                        request.getPaymentMethod(),
                        subMerchantId,
                        splitJson,
                        order.getId().toString(),
                        invoice.getId().toString(),
                        invoice.getOwnerId().toString(),
                        residentId.toString(),
                        invoice.getInvoiceNumber()
                )
        );

        order.setProviderAccessKey(initResult.accessKey());
        order.setCheckoutUrl(initResult.checkoutUrl());
        order.setUpiIntentUrl(initResult.upiIntentUrl());
        order.setStatus(GatewayPaymentStatus.PENDING);
        PaymentOrder saved = orderRepository.save(order);

        recordAudit(saved, Role.RESIDENT, residentId, "GATEWAY_ORDER_CREATED",
                GatewayPaymentStatus.CREATED.name(), GatewayPaymentStatus.PENDING.name(),
                "Provider=" + saved.getProvider() + ", Method=" + saved.getSelectedMethod()
                        + ", TxnId=" + saved.getMerchantTxnId() + ", AmountPaise=" + saved.getAmountPaise());

        return mapOrder(saved);
    }

    @Transactional
    public PaymentOrderResponse handleClientReturn(UUID orderId, UUID residentId, GatewayOrderReturnRequest request) {
        PaymentOrder order = orderRepository.findByIdAndResidentId(orderId, residentId)
                .orElseThrow(() -> new ResourceNotFoundException("Payment order not found for this resident"));

        if (isTerminalStatus(order.getStatus())) {
            return mapOrder(order);
        }

        String hint = request.getOutcomeHint().trim().toUpperCase(Locale.ROOT);
        // Never mark SUCCESS from client return; always query authoritative gateway backend!
        if (gatewayProvider.isConfigured()) {
            try {
                PaymentGatewayProvider.GatewayTransactionResult remote =
                        gatewayProvider.retrieveTransaction(order.getMerchantTxnId());
                if (remote.found() && remote.mappedStatus() != GatewayPaymentStatus.PROCESSING) {
                    PaymentOrder synced = applyGatewayOutcomeLocked(
                            order.getId(),
                            remote.mappedStatus(),
                            remote.providerPaymentId(),
                            remote.bankRefNum(),
                            remote.amountRupees(),
                            remote.providerMode(),
                            remote.errorMessage(),
                            remote.settlementStatus(),
                            remote.settlementReference(),
                            "CLIENT_RETURN_SERVER_VERIFY"
                    );
                    return mapOrder(synced);
                }
            } catch (RuntimeException ex) {
                log.warn("Easebuzz retrieve during client return failed for order={}: {}", order.getId(), ex.getMessage());
            }
        }

        PaymentOrder locked = orderRepository.findByIdForUpdate(order.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Payment order not found"));
        if (isTerminalStatus(locked.getStatus())) {
            return mapOrder(locked);
        }

        String prev = locked.getStatus().name();
        if ("CANCELLED".equals(hint) && locked.getStatus() == GatewayPaymentStatus.PENDING) {
            locked.setStatus(GatewayPaymentStatus.CANCELLED);
            locked.setSettlementStatus(GatewaySettlementStatus.NOT_APPLICABLE);
            locked.setFailureReason(trimOrNull(request.getReason()) != null
                    ? trimOrNull(request.getReason())
                    : "Cancelled by resident");
            PaymentOrder saved = orderRepository.save(locked);
            recordAudit(saved, Role.RESIDENT, residentId, "GATEWAY_ORDER_CANCELLED", prev,
                    saved.getStatus().name(), saved.getFailureReason());
            return mapOrder(saved);
        }

        if (locked.getStatus() == GatewayPaymentStatus.CREATED || locked.getStatus() == GatewayPaymentStatus.PENDING) {
            locked.setStatus(GatewayPaymentStatus.PROCESSING);
            PaymentOrder saved = orderRepository.save(locked);
            recordAudit(saved, Role.RESIDENT, residentId, "GATEWAY_CLIENT_RETURNED", prev,
                    saved.getStatus().name(), "Awaiting authoritative backend verification (" + hint + ")");
            return mapOrder(saved);
        }
        return mapOrder(locked);
    }

    @Transactional
    public PaymentOrderResponse getOrderStatusAndSync(UUID orderId, UUID userId, Role role, boolean forceSync) {
        PaymentOrder order = findScopedOrder(orderId, userId, role);
        if (forceSync && !isTerminalStatus(order.getStatus()) && gatewayProvider.isConfigured()) {
            try {
                PaymentGatewayProvider.GatewayTransactionResult remote =
                        gatewayProvider.retrieveTransaction(order.getMerchantTxnId());
                if (remote.found() && (remote.mappedStatus() == GatewayPaymentStatus.SUCCESS
                        || remote.mappedStatus() == GatewayPaymentStatus.FAILED
                        || remote.mappedStatus() == GatewayPaymentStatus.CANCELLED)) {
                    PaymentOrder updated = applyGatewayOutcomeLocked(
                            order.getId(),
                            remote.mappedStatus(),
                            remote.providerPaymentId(),
                            remote.bankRefNum(),
                            remote.amountRupees(),
                            remote.providerMode(),
                            remote.errorMessage(),
                            remote.settlementStatus(),
                            remote.settlementReference(),
                            "STATUS_POLL_VERIFY"
                    );
                    return mapOrder(updated);
                }
            } catch (RuntimeException ex) {
                log.debug("Gateway sync skipped for order={}: {}", order.getId(), ex.getMessage());
            }
        }
        return mapOrder(order);
    }

    @Transactional(readOnly = true)
    public List<PaymentOrderResponse> listOrders(UUID userId, Role role) {
        List<PaymentOrder> orders = role == Role.OWNER
                ? orderRepository.findAllByOwnerIdOrderByCreatedAtDesc(userId)
                : orderRepository.findAllByResidentIdOrderByCreatedAtDesc(userId);
        return orders.stream().map(this::mapOrder).toList();
    }

    @Transactional
    public String processEasebuzzWebhook(Map<String, String> params, String rawBody, String eventType) {
        PaymentGatewayProvider.GatewayWebhookPayload payload = gatewayProvider.parseAndVerifyWebhook(params, rawBody);

        String txnId = trimOrNull(payload.merchantTxnId());
        String easepayId = trimOrNull(payload.providerPaymentId());
        String rawStatus = trimOrNull(payload.rawStatus());
        String eventKey = gatewayProvider.providerCode() + ":" + eventType + ":"
                + (txnId != null ? txnId : "UNKNOWN") + ":"
                + (easepayId != null ? easepayId : "NONE") + ":"
                + (rawStatus != null ? rawStatus.toLowerCase(Locale.ROOT) : "NONE");

        if (!payload.signatureValid()) {
            saveWebhookEvent(eventKey + ":" + UUID.randomUUID(), eventType, txnId, easepayId, false,
                    "REJECTED_SIGNATURE", rawBody, "Easebuzz reverse SHA-512 signature mismatch");
            throw new UnauthorizedException("Invalid Easebuzz webhook signature");
        }

        if (webhookEventRepository.existsByEventKey(eventKey)) {
            log.info("Duplicate Easebuzz webhook ignored idempotently: eventKey={}", eventKey);
            return "DUPLICATE";
        }

        if (txnId == null) {
            saveWebhookEvent(eventKey, eventType, null, easepayId, true,
                    "IGNORED", rawBody, "Missing txnid in webhook payload");
            return "IGNORED";
        }

        Optional<PaymentOrder> optOrder = orderRepository.findByMerchantTxnIdForUpdate(txnId);
        if (optOrder.isEmpty()) {
            saveWebhookEvent(eventKey, eventType, txnId, easepayId, true,
                    "IGNORED", rawBody, "Order not found for txnid=" + txnId);
            return "IGNORED";
        }

        PaymentOrder order = optOrder.get();
        if (payload.udf3() != null && !payload.udf3().isBlank() && !payload.udf3().equals(order.getOwnerId().toString())) {
            saveWebhookEvent(eventKey, eventType, txnId, easepayId, true,
                    "FAILED", rawBody, "Owner ID mismatch in webhook metadata");
            throw new ForbiddenException("Webhook owner metadata mismatch");
        }

        try {
            applyGatewayOutcomeLocked(
                    order.getId(),
                    payload.mappedStatus(),
                    easepayId,
                    payload.bankRefNum(),
                    payload.amountRupees(),
                    payload.providerMode(),
                    payload.errorMessage(),
                    payload.settlementStatus(),
                    payload.settlementReference(),
                    eventType
            );
            saveWebhookEvent(eventKey, eventType, txnId, easepayId, true, "PROCESSED", rawBody, null);
            return "PROCESSED";
        } catch (RuntimeException ex) {
            saveWebhookEvent(eventKey + ":err:" + UUID.randomUUID().toString().substring(0, 8),
                    eventType, txnId, easepayId, true, "FAILED", rawBody, ex.getMessage());
            throw ex;
        }
    }

    @Transactional
    public PaymentRefundResponse initiateRefund(UUID orderId, UUID ownerId, InitiateRefundRequest request) {
        PaymentOrder order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Payment order not found"));
        if (!order.getOwnerId().equals(ownerId)) {
            throw new ResourceNotFoundException("Payment order not found for this owner");
        }
        if (order.getStatus() != GatewayPaymentStatus.SUCCESS
                && order.getStatus() != GatewayPaymentStatus.PARTIALLY_REFUNDED) {
            throw new BadRequestException("Only confirmed successful gateway payments can be refunded");
        }

        long refundablePaise = Math.max(0L, order.getAmountPaise() - order.getRefundedAmountPaise());
        if (refundablePaise <= 0) {
            throw new BadRequestException("Payment is already fully refunded");
        }

        long refundPaise = request.getAmount() != null
                ? MoneyUtils.toPaise(request.getAmount())
                : refundablePaise;
        if (refundPaise <= 0 || refundPaise > refundablePaise) {
            throw new BadRequestException("Refund amount must be between INR 1.00 and refundable INR "
                    + MoneyUtils.toRupees(refundablePaise));
        }

        User resident = userRepository.findById(order.getResidentId()).orElse(null);
        String merchantRefundId = "RF" + UUID.randomUUID().toString().replace("-", "").substring(0, 20).toUpperCase(Locale.ROOT);
        BigDecimal refundRupees = MoneyUtils.toRupees(refundPaise).setScale(2, RoundingMode.HALF_UP);

        PaymentRefund refund = refundRepository.save(PaymentRefund.builder()
                .paymentOrderId(order.getId())
                .paymentId(order.getPaymentId())
                .ownerId(ownerId)
                .residentId(order.getResidentId())
                .invoiceId(order.getInvoiceId())
                .merchantRefundId(merchantRefundId)
                .amountPaise(refundPaise)
                .currency("INR")
                .reason(request.getReason().trim())
                .status(RefundStatus.INITIATED)
                .initiatedByUserId(ownerId)
                .build());

        PaymentGatewayProvider.GatewayRefundResult result = gatewayProvider.initiateRefund(
                new PaymentGatewayProvider.GatewayRefundCommand(
                        merchantRefundId,
                        order.getMerchantTxnId(),
                        order.getProviderPaymentId(),
                        refundRupees,
                        MoneyUtils.toRupees(order.getAmountPaise()).setScale(2, RoundingMode.HALF_UP),
                        resident != null ? resident.getEmail() : null,
                        resident != null ? resident.getPhone() : null,
                        request.getReason().trim()
                )
        );

        refund.setProviderRefundId(result.providerRefundId());
        refund.setStatus(result.status());
        refund.setProviderResponse(result.rawResponse());
        if (result.status() == RefundStatus.SUCCESS) {
            refund.setRefundedAt(Instant.now());
        }
        PaymentRefund savedRefund = refundRepository.save(refund);

        if (result.accepted()) {
            String prevStatus = order.getStatus().name();
            long nextRefunded = order.getRefundedAmountPaise() + refundPaise;
            order.setRefundedAmountPaise(nextRefunded);
            boolean fullRefund = nextRefunded >= order.getAmountPaise();
            order.setStatus(fullRefund ? GatewayPaymentStatus.REFUNDED : GatewayPaymentStatus.PARTIALLY_REFUNDED);
            orderRepository.save(order);

            if (order.getPaymentId() != null) {
                paymentRepository.findById(order.getPaymentId()).ifPresent(p -> {
                    p.setStatus(fullRefund ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED);
                    paymentRepository.save(p);
                });
            }

            invoiceService.revertPayment(order.getInvoiceId(), ownerId, MoneyUtils.toRupees(refundPaise));
            recordAudit(order, Role.OWNER, ownerId, "GATEWAY_REFUND_INITIATED", prevStatus,
                    order.getStatus().name(), "RefundId=" + merchantRefundId + ", AmountPaise=" + refundPaise);

            notificationService.createNotification(
                    order.getResidentId(),
                    ownerId,
                    "Rent Payment Refund Initiated",
                    "Refund of " + MoneyUtils.formatInrFromPaise(refundPaise)
                            + " for transaction " + order.getMerchantTxnId() + " has been initiated.",
                    NotificationType.PAYMENT,
                    order.getId(),
                    "GATEWAY_PAYMENT_REFUNDED",
                    order.getId()
            );
        } else {
            recordAudit(order, Role.OWNER, ownerId, "GATEWAY_REFUND_FAILED", order.getStatus().name(),
                    order.getStatus().name(), result.message());
            throw new BadRequestException("Gateway refund rejected: " + result.message());
        }

        return mapRefund(savedRefund);
    }

    @Transactional(readOnly = true)
    public List<PaymentRefundResponse> listRefunds(UUID orderId, UUID userId, Role role) {
        PaymentOrder order = findScopedOrder(orderId, userId, role);
        return refundRepository.findAllByPaymentOrderIdOrderByCreatedAtDesc(order.getId())
                .stream()
                .map(this::mapRefund)
                .toList();
    }

    @Transactional
    public List<PaymentOrderResponse> reconcileOwnerOrders(UUID ownerId) {
        List<PaymentOrder> ownerOrders = orderRepository.findAllByOwnerIdOrderByCreatedAtDesc(ownerId);
        if (gatewayProvider.isConfigured()) {
            for (PaymentOrder order : ownerOrders) {
                if (!isTerminalStatus(order.getStatus())) {
                    try {
                        PaymentGatewayProvider.GatewayTransactionResult remote =
                                gatewayProvider.retrieveTransaction(order.getMerchantTxnId());
                        if (remote.found()) {
                            applyGatewayOutcomeLocked(
                                    order.getId(),
                                    remote.mappedStatus(),
                                    remote.providerPaymentId(),
                                    remote.bankRefNum(),
                                    remote.amountRupees(),
                                    remote.providerMode(),
                                    remote.errorMessage(),
                                    remote.settlementStatus(),
                                    remote.settlementReference(),
                                    "OWNER_RECONCILIATION"
                            );
                        }
                    } catch (RuntimeException ex) {
                        log.debug("Reconcile retrieve skipped for {}: {}", order.getMerchantTxnId(), ex.getMessage());
                        automatedNotificationService.notifyReconciliationFailure(order, ex.getMessage());
                    }
                }
            }

            LocalDate today = LocalDate.now(INDIA_ZONE);
            PaymentGatewayProvider.GatewaySettlementResult settlements =
                    gatewayProvider.fetchSettlements(today.minusDays(30), today);
            if (settlements.supported()) {
                for (PaymentGatewayProvider.GatewaySettlementItem item : settlements.items()) {
                    if (item.merchantTxnId() == null) {
                        continue;
                    }
                    orderRepository.findByMerchantTxnIdForUpdate(item.merchantTxnId()).ifPresent(ord -> {
                        if (ord.getOwnerId().equals(ownerId)
                                && (ord.getStatus() == GatewayPaymentStatus.SUCCESS
                                || ord.getStatus() == GatewayPaymentStatus.PARTIALLY_REFUNDED)) {
                            ord.setSettlementStatus(item.status());
                            if (item.settlementReference() != null) {
                                ord.setSettlementReference(item.settlementReference());
                            }
                            if (item.settledAt() != null) {
                                ord.setSettledAt(item.settledAt());
                            }
                            orderRepository.save(ord);
                            if (ord.getPaymentId() != null) {
                                paymentRepository.findById(ord.getPaymentId()).ifPresent(p -> {
                                    p.setSettlementStatus(item.status().name());
                                    paymentRepository.save(p);
                                });
                            }
                        }
                    });
                }
            }
        }
        return orderRepository.findAllByOwnerIdOrderByCreatedAtDesc(ownerId).stream()
                .map(this::mapOrder)
                .toList();
    }

    @Transactional
    public int reconcileAllNonTerminalOrders() {
        if (!gatewayProvider.isConfigured()) {
            return 0;
        }
        List<PaymentOrder> openOrders = orderRepository.findAllByStatusInOrderByCreatedAtAsc(
                EnumSet.of(GatewayPaymentStatus.CREATED, GatewayPaymentStatus.PENDING, GatewayPaymentStatus.PROCESSING));
        int updated = 0;
        for (PaymentOrder order : openOrders) {
            try {
                PaymentGatewayProvider.GatewayTransactionResult remote =
                        gatewayProvider.retrieveTransaction(order.getMerchantTxnId());
                if (remote.found()) {
                    applyGatewayOutcomeLocked(
                            order.getId(),
                            remote.mappedStatus(),
                            remote.providerPaymentId(),
                            remote.bankRefNum(),
                            remote.amountRupees(),
                            remote.providerMode(),
                            remote.errorMessage(),
                            remote.settlementStatus(),
                            remote.settlementReference(),
                            "SCHEDULED_RECONCILIATION"
                    );
                    updated++;
                }
            } catch (RuntimeException ex) {
                log.debug("Scheduled reconcile skipped for txn={}: {}", order.getMerchantTxnId(), ex.getMessage());
                automatedNotificationService.notifyReconciliationFailure(order, ex.getMessage());
            }
        }
        return updated;
    }

    @Transactional(readOnly = true)
    public PaymentReceiptResponse getOrderReceipt(UUID orderId, UUID userId, Role role) {
        PaymentOrder order = findScopedOrder(orderId, userId, role);
        if (order.getPaymentId() == null) {
            throw new BadRequestException("Official rent receipt is only available after backend payment confirmation");
        }
        return paymentService.getPaymentReceipt(order.getPaymentId(), userId, role);
    }

    @Transactional
    public byte[] getOrderReceiptPdf(UUID orderId, UUID userId, Role role) {
        return paymentDocumentService.downloadReceiptPdfForGatewayOrder(orderId, userId, role).bytes();
    }

    protected PaymentOrder applyGatewayOutcomeLocked(
            UUID orderId,
            GatewayPaymentStatus incomingStatus,
            String providerPaymentId,
            String bankRefNum,
            BigDecimal incomingAmountRupees,
            String providerMode,
            String failureReason,
            GatewaySettlementStatus settlementStatus,
            String settlementReference,
            String source) {
        PaymentOrder order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Payment order not found"));

        if (providerPaymentId != null && !providerPaymentId.isBlank()) {
            order.setProviderPaymentId(providerPaymentId);
        }
        if (bankRefNum != null && !bankRefNum.isBlank()) {
            order.setBankRefNum(bankRefNum);
        }
        if (providerMode != null && !providerMode.isBlank()) {
            order.setProviderMode(providerMode);
        }

        // Handle settlement updates even if payment is already confirmed SUCCESS
        if (order.getStatus() == GatewayPaymentStatus.SUCCESS || order.getPaymentId() != null) {
            if (settlementStatus != null && settlementStatus != GatewaySettlementStatus.NOT_APPLICABLE
                    && (order.getSettlementStatus() != GatewaySettlementStatus.SETTLED
                    || settlementStatus == GatewaySettlementStatus.SETTLED)) {
                order.setSettlementStatus(settlementStatus);
                if (settlementReference != null) {
                    order.setSettlementReference(settlementReference);
                }
                if (settlementStatus == GatewaySettlementStatus.SETTLED && order.getSettledAt() == null) {
                    order.setSettledAt(Instant.now());
                }
                orderRepository.save(order);
                if (order.getPaymentId() != null) {
                    paymentRepository.findById(order.getPaymentId()).ifPresent(p -> {
                        p.setSettlementStatus(order.getSettlementStatus().name());
                        paymentRepository.save(p);
                    });
                }
            }
            return order;
        }

        if (incomingStatus == GatewayPaymentStatus.SUCCESS) {
            if (incomingAmountRupees != null) {
                long incomingPaise = MoneyUtils.toPaise(incomingAmountRupees);
                if (incomingPaise != order.getAmountPaise()) {
                    recordAudit(order, Role.OWNER, order.getOwnerId(), "GATEWAY_AMOUNT_MISMATCH",
                            order.getStatus().name(), GatewayPaymentStatus.FAILED.name(),
                            "ExpectedPaise=" + order.getAmountPaise() + ", ReceivedPaise=" + incomingPaise);
                    order.setStatus(GatewayPaymentStatus.FAILED);
                    order.setSettlementStatus(GatewaySettlementStatus.NOT_APPLICABLE);
                    order.setFailureReason("Gateway amount mismatch detected during backend verification");
                    PaymentOrder failedOrder = orderRepository.save(order);
                    automatedNotificationService.notifyGatewayFailure(failedOrder);
                    return failedOrder;
                }
            }

            // Double-guard against duplicate ledger entry
            Optional<Payment> existingPayment = paymentRepository.findByGatewayOrderId(order.getId());
            if (existingPayment.isPresent()) {
                order.setPaymentId(existingPayment.get().getId());
                order.setStatus(GatewayPaymentStatus.SUCCESS);
                return orderRepository.save(order);
            }

            String prevStatus = order.getStatus().name();
            Instant now = Instant.now();
            BigDecimal paidRupees = MoneyUtils.toRupees(order.getAmountPaise());
            RentInvoice updatedInvoice = invoiceService.applyPayment(order.getInvoiceId(), order.getOwnerId(), paidRupees);

            PaymentMethod ledgerMethod = resolveLedgerPaymentMethod(order.getSelectedMethod(), providerMode);
            String reference = firstNonBlank(bankRefNum, providerPaymentId, order.getMerchantTxnId());
            GatewaySettlementStatus nextSettlement = settlementStatus != null && settlementStatus != GatewaySettlementStatus.NOT_APPLICABLE
                    ? settlementStatus
                    : GatewaySettlementStatus.PENDING;

            Payment savedPayment = paymentRepository.save(Payment.builder()
                    .ownerId(order.getOwnerId())
                    .residentId(order.getResidentId())
                    .invoiceId(order.getInvoiceId())
                    .idempotencyKey("gw-" + order.getId())
                    .paymentMethod(ledgerMethod)
                    .amount(paidRupees)
                    .currency(order.getCurrency())
                    .referenceNumber(reference)
                    .status(PaymentStatus.COMPLETED)
                    .notes("Easebuzz " + ledgerMethod.name() + " (" + source + ")")
                    .paidAt(now)
                    .gatewayOrderId(order.getId())
                    .gatewayProvider(order.getProvider())
                    .settlementStatus(nextSettlement.name())
                    .build());

            String receiptNumber = "REC-" + savedPayment.getId().toString().substring(0, 8).toUpperCase(Locale.ROOT);
            order.setPaymentId(savedPayment.getId());
            order.setStatus(GatewayPaymentStatus.SUCCESS);
            order.setPaidAt(now);
            order.setReceiptNumber(receiptNumber);
            order.setSettlementStatus(nextSettlement);
            if (settlementReference != null) {
                order.setSettlementReference(settlementReference);
            }
            if (nextSettlement == GatewaySettlementStatus.SETTLED) {
                order.setSettledAt(now);
            }
            order.setFailureReason(null);
            PaymentOrder savedOrder = orderRepository.save(order);

            recordAudit(savedOrder, Role.RESIDENT, savedOrder.getResidentId(), "GATEWAY_PAYMENT_CONFIRMED",
                    prevStatus, GatewayPaymentStatus.SUCCESS.name(),
                    "Source=" + source + ", EasebuzzId=" + providerPaymentId + ", BankRef=" + bankRefNum
                            + ", Receipt=" + receiptNumber);

            paymentDocumentService.tryGenerateDocumentsSafely(savedPayment.getId(), savedOrder.getId(), null);
            automatedNotificationService.notifyVerifiedPaymentSuccess(
                    savedOrder, savedPayment, updatedInvoice, receiptNumber, reference);
            return savedOrder;
        }

        if (incomingStatus == GatewayPaymentStatus.FAILED || incomingStatus == GatewayPaymentStatus.CANCELLED) {
            if (!isTerminalStatus(order.getStatus())) {
                String prev = order.getStatus().name();
                order.setStatus(incomingStatus);
                order.setSettlementStatus(GatewaySettlementStatus.NOT_APPLICABLE);
                order.setFailureReason(firstNonBlank(failureReason,
                        incomingStatus == GatewayPaymentStatus.CANCELLED ? "Payment cancelled" : "Payment failed at gateway"));
                PaymentOrder saved = orderRepository.save(order);
                recordAudit(saved, Role.RESIDENT, saved.getResidentId(),
                        incomingStatus == GatewayPaymentStatus.CANCELLED ? "GATEWAY_PAYMENT_CANCELLED" : "GATEWAY_PAYMENT_FAILED",
                        prev, incomingStatus.name(), saved.getFailureReason());
                if (incomingStatus == GatewayPaymentStatus.FAILED) {
                    automatedNotificationService.notifyGatewayFailure(saved);
                }
                return saved;
            }
        } else if (incomingStatus == GatewayPaymentStatus.PROCESSING
                && (order.getStatus() == GatewayPaymentStatus.CREATED || order.getStatus() == GatewayPaymentStatus.PENDING)) {
            order.setStatus(GatewayPaymentStatus.PROCESSING);
            return orderRepository.save(order);
        }

        return order;
    }

    private void validateOwnerOnboarding(OwnerProfile ownerProfile) {
        PaymentGatewayProperties.Easebuzz cfg = gatewayProperties.getEasebuzz();
        if (ownerProfile != null && ownerProfile.getGatewayKycStatus() == GatewayKycStatus.REJECTED) {
            throw new BadRequestException("Owner payment gateway onboarding is currently suspended/rejected");
        }
        if (cfg.isRequireOwnerOnboarding()) {
            if (ownerProfile == null || ownerProfile.getGatewayKycStatus() != GatewayKycStatus.APPROVED) {
                throw new BadRequestException("PG Owner has not completed Easebuzz merchant KYC onboarding yet");
            }
            if (cfg.isSlicesEnabled()
                    && (ownerProfile.getGatewaySplitLabel() == null || ownerProfile.getGatewaySplitLabel().isBlank())) {
                throw new BadRequestException("PG Owner Slices split label is not configured");
            }
        }
    }

    private String buildSlicesSplitJson(OwnerProfile ownerProfile, long amountPaise) {
        if (!gatewayProperties.getEasebuzz().isSlicesEnabled() || ownerProfile == null
                || !ownerProfile.isGatewaySlicesEnabled()) {
            return null;
        }
        String label = trimOrNull(ownerProfile.getGatewaySplitLabel());
        if (label == null) {
            return null;
        }
        try {
            Map<String, BigDecimal> splits = new LinkedHashMap<>();
            splits.put(label, MoneyUtils.toRupees(amountPaise).setScale(2, RoundingMode.HALF_UP));
            return objectMapper.writeValueAsString(splits);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to serialize Easebuzz Slices split_payments JSON", ex);
        }
    }

    private void saveWebhookEvent(
            String eventKey,
            String eventType,
            String merchantTxnId,
            String providerPaymentId,
            boolean signatureValid,
            String processingStatus,
            String payload,
            String errorMessage) {
        webhookEventRepository.save(PaymentWebhookEvent.builder()
                .provider(gatewayProvider.providerCode())
                .eventKey(eventKey)
                .eventType(eventType)
                .merchantTxnId(merchantTxnId)
                .providerPaymentId(providerPaymentId)
                .signatureValid(signatureValid)
                .processingStatus(processingStatus)
                .payload(payload != null ? payload : "")
                .errorMessage(errorMessage)
                .processedAt(Instant.now())
                .build());
    }

    private void recordAudit(
            PaymentOrder order,
            Role actorRole,
            UUID actorUserId,
            String action,
            String prevStatus,
            String newStatus,
            String details) {
        auditLogRepository.save(PaymentAuditLog.builder()
                .paymentOrderId(order.getId())
                .invoiceId(order.getInvoiceId())
                .ownerId(order.getOwnerId())
                .residentId(order.getResidentId())
                .actorUserId(actorUserId)
                .actorRole(actorRole.name())
                .action(action)
                .previousStatus(prevStatus)
                .newStatus(newStatus)
                .details(details)
                .build());
    }

    private PaymentOrder findScopedOrder(UUID orderId, UUID userId, Role role) {
        return role == Role.OWNER
                ? orderRepository.findByIdAndOwnerId(orderId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment order not found for this owner"))
                : orderRepository.findByIdAndResidentId(orderId, userId)
                        .orElseThrow(() -> new ResourceNotFoundException("Payment order not found for this resident"));
    }

    private PaymentOrderResponse mapOrder(PaymentOrder order) {
        Property prop = propertyRepository.findById(order.getPropertyId()).orElse(null);
        Booking booking = bookingRepository.findById(order.getBookingId()).orElse(null);
        Room room = booking != null ? roomRepository.findById(booking.getRoomId()).orElse(null) : null;
        Bed bed = booking != null ? bedRepository.findById(booking.getBedId()).orElse(null) : null;
        User resident = userRepository.findById(order.getResidentId()).orElse(null);
        RentInvoice invoice = invoiceRepository.findById(order.getInvoiceId()).orElse(null);

        return PaymentOrderResponse.builder()
                .id(order.getId())
                .ownerId(order.getOwnerId())
                .propertyId(order.getPropertyId())
                .bookingId(order.getBookingId())
                .residentId(order.getResidentId())
                .invoiceId(order.getInvoiceId())
                .paymentId(order.getPaymentId())
                .propertyName(prop != null ? prop.getName() : "PG Property")
                .roomNumber(room != null ? room.getRoomNumber() : "-")
                .bedCode(bed != null ? bed.getBedCode() : "-")
                .residentName(resident != null ? resident.getFullName() : "Resident")
                .residentPhone(resident != null ? resident.getPhone() : null)
                .invoiceNumber(invoice != null ? invoice.getInvoiceNumber() : "-")
                .billingMonth(invoice != null ? invoice.getBillingMonth() : null)
                .idempotencyKey(order.getIdempotencyKey())
                .merchantTxnId(order.getMerchantTxnId())
                .provider(order.getProvider())
                .providerPaymentId(order.getProviderPaymentId())
                .bankRefNum(order.getBankRefNum())
                .selectedMethod(order.getSelectedMethod())
                .providerMode(order.getProviderMode())
                .upiApp(order.getUpiApp())
                .amountPaise(order.getAmountPaise())
                .amount(MoneyUtils.toRupees(order.getAmountPaise()))
                .currency(order.getCurrency())
                .refundedAmountPaise(order.getRefundedAmountPaise())
                .refundedAmount(MoneyUtils.toRupees(order.getRefundedAmountPaise()))
                .status(order.getStatus())
                .settlementStatus(order.getSettlementStatus())
                .settlementReference(order.getSettlementReference())
                .settledAt(order.getSettledAt())
                .splitLabel(order.getSplitLabel())
                .subMerchantId(order.getSubMerchantId())
                .receiptNumber(order.getReceiptNumber())
                .failureReason(order.getFailureReason())
                .checkoutUrl(order.getCheckoutUrl())
                .upiIntentUrl(order.getUpiIntentUrl())
                .callbackSchemePrefix(CALLBACK_SCHEME_PREFIX)
                .paidAt(order.getPaidAt())
                .expiresAt(order.getExpiresAt())
                .createdAt(order.getCreatedAt())
                .updatedAt(order.getUpdatedAt())
                .build();
    }

    private PaymentRefundResponse mapRefund(PaymentRefund refund) {
        return PaymentRefundResponse.builder()
                .id(refund.getId())
                .paymentOrderId(refund.getPaymentOrderId())
                .paymentId(refund.getPaymentId())
                .ownerId(refund.getOwnerId())
                .residentId(refund.getResidentId())
                .invoiceId(refund.getInvoiceId())
                .merchantRefundId(refund.getMerchantRefundId())
                .providerRefundId(refund.getProviderRefundId())
                .amountPaise(refund.getAmountPaise())
                .amount(MoneyUtils.toRupees(refund.getAmountPaise()))
                .currency(refund.getCurrency())
                .reason(refund.getReason())
                .status(refund.getStatus())
                .refundedAt(refund.getRefundedAt())
                .createdAt(refund.getCreatedAt())
                .build();
    }

    private PaymentMethod resolveLedgerPaymentMethod(GatewayPaymentMethod selected, String providerMode) {
        if (providerMode != null) {
            String m = providerMode.trim().toUpperCase(Locale.ROOT);
            if ("UPI".equals(m)) return PaymentMethod.UPI_GATEWAY;
            if ("DC".equals(m)) return PaymentMethod.DEBIT_CARD;
            if ("CC".equals(m)) return PaymentMethod.CREDIT_CARD;
            if ("NB".equals(m)) return PaymentMethod.NET_BANKING;
        }
        return selected.toLedgerPaymentMethod();
    }

    private boolean isTerminalStatus(GatewayPaymentStatus status) {
        return status == GatewayPaymentStatus.SUCCESS
                || status == GatewayPaymentStatus.FAILED
                || status == GatewayPaymentStatus.CANCELLED
                || status == GatewayPaymentStatus.REFUNDED
                || status == GatewayPaymentStatus.PARTIALLY_REFUNDED;
    }

    private String generateMerchantTxnId() {
        return "SL" + UUID.randomUUID().toString().replace("-", "").substring(0, 22).toUpperCase(Locale.ROOT);
    }

    private String normalizeIndianPhoneForGateway(String phone) {
        if (phone == null || phone.isBlank()) {
            return "9999999999";
        }
        String digits = phone.replaceAll("\\D", "");
        if (digits.length() >= 10) {
            return digits.substring(digits.length() - 10);
        }
        return "9999999999";
    }

    private long resolveInvoiceBasePaise(RentInvoice inv) {
        return inv.getBaseRentPaise() > 0 || inv.getBaseRent() == null
                ? inv.getBaseRentPaise() : MoneyUtils.toPaise(inv.getBaseRent());
    }

    private long resolveInvoiceAddPaise(RentInvoice inv) {
        return inv.getAdditionalChargesPaise() > 0 || inv.getUtilityCharges() == null
                ? inv.getAdditionalChargesPaise() : MoneyUtils.toPaise(inv.getUtilityCharges());
    }

    private long resolveInvoicePenaltyPaise(RentInvoice inv) {
        return inv.getPenaltyFeePaise() > 0 || inv.getPenaltyFee() == null
                ? inv.getPenaltyFeePaise() : MoneyUtils.toPaise(inv.getPenaltyFee());
    }

    private long resolveInvoiceTotalPaise(RentInvoice inv) {
        return inv.getTotalAmountPaise() > 0 || inv.getTotalAmount() == null
                ? inv.getTotalAmountPaise() : MoneyUtils.toPaise(inv.getTotalAmount());
    }

    private long resolveInvoicePaidPaise(RentInvoice inv) {
        return inv.getPaidAmountPaise() > 0 || inv.getPaidAmount() == null
                ? inv.getPaidAmountPaise() : MoneyUtils.toPaise(inv.getPaidAmount());
    }

    private String trimOrNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }

    private String trimTrailingSlash(String url) {
        if (url == null) return "";
        String t = url.trim();
        while (t.endsWith("/")) {
            t = t.substring(0, t.length() - 1);
        }
        return t;
    }

    private String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return null;
    }
}
