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
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import com.pgmanagement.saas.shared.exception.UnauthorizedException;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;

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
import java.util.Set;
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
    private final PlatformTransactionManager transactionManager;
    private final EntityManager entityManager;

    private static final EnumSet<RefundStatus> PENDING_REFUNDS =
            EnumSet.of(RefundStatus.INITIATED, RefundStatus.PROCESSING);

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

    public PaymentOrderResponse createAndInitiateOrder(UUID residentId, CreateGatewayOrderRequest request) {
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        CheckoutReservation reservation = transaction.execute(status -> reserveCheckout(residentId, request));
        if (reservation.existing() != null) {
            return reservation.existing();
        }

        // Keep the reservation if the provider response is lost; reconciliation uses the same transaction ID.
        PaymentGatewayProvider.GatewayInitiationResult result = gatewayProvider.initiatePayment(reservation.command());
        return transaction.execute(status -> {
            PaymentOrder order = lockOrderWithInvoice(reservation.orderId());
            if (!order.isProviderClosed() && (order.getStatus() == GatewayPaymentStatus.CREATED
                    || order.getStatus() == GatewayPaymentStatus.PROCESSING)) {
                String previous = order.getStatus().name();
                order.setProviderAccessKey(result.accessKey());
                order.setCheckoutUrl(result.checkoutUrl());
                order.setUpiIntentUrl(result.upiIntentUrl());
                if (order.getStatus() == GatewayPaymentStatus.CREATED) {
                    order.setStatus(GatewayPaymentStatus.PENDING);
                }
                recordAudit(order, Role.RESIDENT, residentId, "GATEWAY_ORDER_CREATED",
                        previous, order.getStatus().name(), null);
            }
            return mapOrder(order);
        });
    }

    private CheckoutReservation reserveCheckout(UUID residentId, CreateGatewayOrderRequest request) {
        RentInvoice invoice = invoiceService.lockInvoice(request.getInvoiceId());
        if (!invoice.getResidentId().equals(residentId)) {
            throw new ResourceNotFoundException("Invoice not found for this resident");
        }
        String idempotencyKey = request.getIdempotencyKey().trim();
        Optional<PaymentOrder> existingByKey = orderRepository.findByIdempotencyKey(idempotencyKey);
        if (existingByKey.isPresent()) {
            PaymentOrder existing = existingByKey.get();
            if (!existing.getResidentId().equals(residentId) || !existing.getInvoiceId().equals(invoice.getId())) {
                throw new ConflictException("Idempotency key belongs to a different checkout");
            }
            return new CheckoutReservation(null, null, mapOrder(existing));
        }

        if (!gatewayProvider.isConfigured()) {
            throw new ServiceUnavailableException("Payment gateway is not configured");
        }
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

        if (refundRepository.existsByInvoiceIdAndStatusIn(invoice.getId(), PENDING_REFUNDS)) {
            throw new ConflictException("A refund for this invoice is awaiting confirmation");
        }
        List<PaymentOrder> openOrders = orderRepository.findAllByInvoiceIdAndProviderClosedFalseAndStatusIn(
                invoice.getId(), GatewayPaymentStatus.POSSIBLY_PAYABLE);
        for (PaymentOrder openOrder : openOrders) {
            PaymentGatewayProvider.GatewayTransactionResult remote;
            try {
                remote = gatewayProvider.retrieveTransaction(openOrder.getMerchantTxnId());
            } catch (RuntimeException ex) {
                throw new ConflictException("Could not verify whether the existing checkout is closed");
            }
            if (!matchesOrder(openOrder, remote)) {
                throw new ConflictException("An existing checkout is awaiting provider confirmation");
            }
            if (remote.mappedStatus() == GatewayPaymentStatus.SUCCESS) {
                PaymentOrder settled = applyProviderOutcome(openOrder, remote, "CHECKOUT_RECONCILIATION");
                return new CheckoutReservation(null, null, mapOrder(settled));
            }
            if (!isProviderClosed(remote)) {
                throw new ConflictException("An existing checkout is still payable");
            }
            applyProviderOutcome(openOrder, remote, "CHECKOUT_RECONCILIATION");
        }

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

        PaymentGatewayProvider.GatewayInitiationCommand command = new PaymentGatewayProvider.GatewayInitiationCommand(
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
        );
        return new CheckoutReservation(order.getId(), command, null);
    }

    private record CheckoutReservation(UUID orderId, PaymentGatewayProvider.GatewayInitiationCommand command,
                                       PaymentOrderResponse existing) {
    }

    @Transactional
    public PaymentOrderResponse handleClientReturn(UUID orderId, UUID residentId, GatewayOrderReturnRequest request) {
        PaymentOrder order = orderRepository.findByIdAndResidentId(orderId, residentId)
                .orElseThrow(() -> new ResourceNotFoundException("Payment order not found for this resident"));

        if (!needsProviderVerification(order)) {
            return mapOrder(order);
        }

        // Never mark SUCCESS from client return; always query authoritative gateway backend!
        if (gatewayProvider.isConfigured()) {
            try {
                PaymentGatewayProvider.GatewayTransactionResult remote =
                        gatewayProvider.retrieveTransaction(order.getMerchantTxnId());
                if (matchesOrder(order, remote) && remote.mappedStatus() != GatewayPaymentStatus.PROCESSING) {
                    PaymentOrder synced = applyProviderOutcome(order, remote, "CLIENT_RETURN_SERVER_VERIFY");
                    return mapOrder(synced);
                }
            } catch (RuntimeException ex) {
                log.warn("Easebuzz retrieve during client return failed for order={}: {}", order.getId(), ex.getMessage());
            }
        }

        PaymentOrder locked = lockOrderWithInvoice(order.getId());
        if (isTerminalStatus(locked.getStatus())) {
            return mapOrder(locked);
        }

        String prev = locked.getStatus().name();
        if (locked.getStatus() == GatewayPaymentStatus.PENDING) {
            locked.setStatus(GatewayPaymentStatus.PROCESSING);
            PaymentOrder saved = orderRepository.save(locked);
            recordAudit(saved, Role.RESIDENT, residentId, "GATEWAY_CLIENT_RETURNED", prev,
                    saved.getStatus().name(), "Awaiting authoritative backend verification (" + request.getOutcomeHint() + ")");
            return mapOrder(saved);
        }
        return mapOrder(locked);
    }

    @Transactional
    public PaymentOrderResponse getOrderStatusAndSync(UUID orderId, UUID userId, Role role, boolean forceSync) {
        PaymentOrder order = findScopedOrder(orderId, userId, role);
        if (forceSync && needsProviderVerification(order) && gatewayProvider.isConfigured()) {
            try {
                PaymentGatewayProvider.GatewayTransactionResult remote =
                        gatewayProvider.retrieveTransaction(order.getMerchantTxnId());
                if (matchesOrder(order, remote) && (remote.mappedStatus() == GatewayPaymentStatus.SUCCESS
                        || remote.mappedStatus() == GatewayPaymentStatus.FAILED
                        || remote.mappedStatus() == GatewayPaymentStatus.CANCELLED)) {
                    PaymentOrder updated = applyProviderOutcome(order, remote, "STATUS_POLL_VERIFY");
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
        return listOrders(userId, role, null);
    }

    @Transactional(readOnly = true)
    public List<PaymentOrderResponse> listOrders(UUID userId, Role role, UUID propertyId) {
        List<PaymentOrder> orders = role == Role.OWNER
                ? orderRepository.findAllByOwnerIdOrderByCreatedAtDesc(userId)
                : orderRepository.findAllByResidentIdOrderByCreatedAtDesc(userId);
        return orders.stream()
                .filter(item -> propertyId == null || role != Role.OWNER || propertyId.equals(item.getPropertyId()))
                .map(this::mapOrder).toList();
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

        Optional<PaymentOrder> optOrder = orderRepository.findByMerchantTxnId(txnId);
        if (optOrder.isEmpty()) {
            saveWebhookEvent(eventKey, eventType, txnId, easepayId, true,
                    "IGNORED", rawBody, "Order not found for txnid=" + txnId);
            return "IGNORED";
        }

        PaymentOrder order = lockOrderWithInvoice(optOrder.get().getId());
        if (webhookEventRepository.existsByEventKey(eventKey)) {
            return "DUPLICATE";
        }
        if (payload.udf3() != null && !payload.udf3().isBlank() && !payload.udf3().equals(order.getOwnerId().toString())) {
            saveWebhookEvent(eventKey, eventType, txnId, easepayId, true,
                    "FAILED", rawBody, "Owner ID mismatch in webhook metadata");
            throw new ForbiddenException("Webhook owner metadata mismatch");
        }

        try {
            if (payload.mappedStatus() == GatewayPaymentStatus.REFUNDED
                    || payload.mappedStatus() == GatewayPaymentStatus.PARTIALLY_REFUNDED) {
                reconcilePendingRefunds(refundRepository.findAllByPaymentOrderIdOrderByCreatedAtDesc(order.getId())
                        .stream().filter(refund -> PENDING_REFUNDS.contains(refund.getStatus())).toList());
                return "PROCESSED";
            }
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

    public PaymentRefundResponse initiateRefund(UUID orderId, UUID ownerId, InitiateRefundRequest request) {
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        RefundReservation reservation = transaction.execute(status -> reserveRefund(orderId, ownerId, request));
        PaymentGatewayProvider.GatewayRefundResult result = gatewayProvider.initiateRefund(reservation.command());
        PaymentRefundResponse response = transaction.execute(status -> {
            PaymentOrder order = lockOrderWithInvoice(orderId);
            PaymentRefund refund = refundRepository.findById(reservation.refundId()).orElseThrow();
            if (PENDING_REFUNDS.contains(refund.getStatus())) {
                if (result.providerRefundId() != null) {
                    refund.setProviderRefundId(result.providerRefundId());
                }
                refund.setProviderResponse(result.rawResponse());
                refund.setStatus(result.accepted() ? RefundStatus.PROCESSING : RefundStatus.FAILED);
                recordAudit(order, Role.OWNER, ownerId,
                        result.accepted() ? "GATEWAY_REFUND_INITIATED" : "GATEWAY_REFUND_FAILED",
                        RefundStatus.INITIATED.name(), refund.getStatus().name(),
                        "RefundId=" + refund.getMerchantRefundId());
                if (result.accepted()) {
                    notificationService.createNotification(order.getResidentId(), ownerId,
                            "Rent Payment Refund Initiated",
                            "Refund of " + MoneyUtils.formatInrFromPaise(refund.getAmountPaise())
                                    + " for transaction " + order.getMerchantTxnId() + " has been initiated.",
                            NotificationType.PAYMENT, orderId, "GATEWAY_PAYMENT_REFUNDED", orderId);
                }
            }
            return mapRefund(refund);
        });
        if (!result.accepted()) {
            throw new BadRequestException("Gateway refund rejected: " + result.message());
        }
        if (result.status() == RefundStatus.SUCCESS) {
            reconcileRefund(reservation.refundId(), orderId, reservation.command().providerPaymentId(),
                    reservation.command().merchantRefundId());
            return mapRefund(refundRepository.findById(reservation.refundId()).orElseThrow());
        }
        return response;
    }

    private RefundReservation reserveRefund(UUID orderId, UUID ownerId, InitiateRefundRequest request) {
        PaymentOrder order = lockOrderWithInvoice(orderId);
        if (!order.getOwnerId().equals(ownerId)) {
            throw new ResourceNotFoundException("Payment order not found for this owner");
        }
        if (!gatewayProvider.isConfigured()) {
            throw new ServiceUnavailableException("Payment gateway is not configured");
        }
        if (order.getStatus() != GatewayPaymentStatus.SUCCESS
                && order.getStatus() != GatewayPaymentStatus.PARTIALLY_REFUNDED) {
            throw new BadRequestException("Only confirmed successful gateway payments can be refunded");
        }

        if (order.getPaymentId() == null || trimOrNull(order.getProviderPaymentId()) == null) {
            throw new BadRequestException("Confirmed gateway payment reference is required for refunds");
        }
        if (orderRepository.existsByInvoiceIdAndProviderClosedFalseAndStatusIn(
                order.getInvoiceId(), GatewayPaymentStatus.POSSIBLY_PAYABLE)) {
            throw new ConflictException("An existing gateway checkout must be resolved before issuing a refund");
        }
        if (refundRepository.existsByInvoiceIdAndStatusIn(order.getInvoiceId(), PENDING_REFUNDS)) {
            throw new ConflictException("A refund for this invoice is already awaiting confirmation");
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

        PaymentGatewayProvider.GatewayRefundCommand command = new PaymentGatewayProvider.GatewayRefundCommand(
                merchantRefundId, order.getMerchantTxnId(), order.getProviderPaymentId(), refundRupees,
                MoneyUtils.toRupees(order.getAmountPaise()).setScale(2, RoundingMode.HALF_UP),
                resident != null ? resident.getEmail() : null, resident != null ? resident.getPhone() : null,
                request.getReason().trim()
        );
        return new RefundReservation(refund.getId(), command);
    }

    private record RefundReservation(UUID refundId, PaymentGatewayProvider.GatewayRefundCommand command) {
    }

    private void reconcileRefund(UUID refundId, UUID orderId, String providerPaymentId, String merchantRefundId) {
        PaymentGatewayProvider.GatewayRefundVerification verified;
        try {
            verified = gatewayProvider.retrieveRefund(providerPaymentId, merchantRefundId);
        } catch (RuntimeException ex) {
            log.warn("Refund status lookup failed for {}", refundId);
            return;
        }
        if (verified == null || PENDING_REFUNDS.contains(verified.status())) {
            return;
        }
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            PaymentOrder order = lockOrderWithInvoice(orderId);
            PaymentRefund refund = refundRepository.findById(refundId).orElseThrow();
            if (!PENDING_REFUNDS.contains(refund.getStatus())) {
                return;
            }
            if (verified.amountRupees() == null
                    || verified.amountRupees().compareTo(MoneyUtils.toRupees(refund.getAmountPaise())) != 0
                    || (refund.getProviderRefundId() != null
                        && !refund.getProviderRefundId().equals(verified.providerRefundId()))) {
                log.warn("Refund verification failed identity or amount checks for {}", refundId);
                return;
            }
            refund.setProviderRefundId(verified.providerRefundId());
            refund.setProviderResponse(verified.rawResponse());
            refund.setStatus(verified.status());
            if (verified.status() == RefundStatus.SUCCESS) {
                refund.setRefundedAt(Instant.now());
                if (!refund.isLedgerApplied()) {
                    applyVerifiedRefund(order, refund);
                }
            } else if (refund.isLedgerApplied()) {
                log.error("Previously posted legacy refund {} failed at the provider and requires ledger review", refundId);
            }
        });
    }

    private void applyVerifiedRefund(PaymentOrder order, PaymentRefund refund) {
        long refunded = Math.addExact(order.getRefundedAmountPaise(), refund.getAmountPaise());
        if (refunded > order.getAmountPaise()) {
            throw new ConflictException("Confirmed refunds exceed the original payment");
        }
        Payment payment = paymentRepository.findById(order.getPaymentId()).orElseThrow();
        boolean fullyRefunded = refunded == order.getAmountPaise();
        String previous = order.getStatus().name();
        order.setRefundedAmountPaise(refunded);
        order.setStatus(fullyRefunded ? GatewayPaymentStatus.REFUNDED : GatewayPaymentStatus.PARTIALLY_REFUNDED);
        payment.setStatus(fullyRefunded ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED);
        invoiceService.revertPayment(order.getInvoiceId(), order.getOwnerId(), MoneyUtils.toRupees(refund.getAmountPaise()));
        refund.setLedgerApplied(true);
        recordAudit(order, Role.OWNER, order.getOwnerId(), "GATEWAY_REFUND_CONFIRMED", previous,
                order.getStatus().name(), "RefundId=" + refund.getMerchantRefundId());
    }

    private void reconcilePendingRefunds(List<PaymentRefund> refunds) {
        for (PaymentRefund refund : refunds) {
            try {
                PaymentOrder order = orderRepository.findById(refund.getPaymentOrderId()).orElseThrow();
                if (order.getProviderPaymentId() != null) {
                    reconcileRefund(refund.getId(), order.getId(), order.getProviderPaymentId(),
                            refund.getMerchantRefundId());
                }
            } catch (RuntimeException ex) {
                log.warn("Refund {} could not be reconciled", refund.getId());
            }
        }
    }

    @Transactional(readOnly = true)
    public List<PaymentRefundResponse> listRefunds(UUID orderId, UUID userId, Role role) {
        PaymentOrder order = findScopedOrder(orderId, userId, role);
        return refundRepository.findAllByPaymentOrderIdOrderByCreatedAtDesc(order.getId())
                .stream()
                .map(this::mapRefund)
                .toList();
    }

    public List<PaymentOrderResponse> reconcileOwnerOrders(UUID ownerId) {
        List<PaymentOrder> ownerOrders = orderRepository.findAllByOwnerIdOrderByCreatedAtDesc(ownerId);
        if (gatewayProvider.isConfigured()) {
            reconcilePendingRefunds(refundRepository.findAllByOwnerIdAndStatusIn(ownerId, PENDING_REFUNDS));
            TransactionTemplate transaction = new TransactionTemplate(transactionManager);
            for (PaymentOrder order : ownerOrders) {
                if (needsProviderVerification(order)) {
                    try {
                        PaymentGatewayProvider.GatewayTransactionResult remote =
                                gatewayProvider.retrieveTransaction(order.getMerchantTxnId());
                        if (matchesOrder(order, remote)) {
                            transaction.executeWithoutResult(status -> applyProviderOutcome(order, remote, "OWNER_RECONCILIATION"));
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
                    transaction.executeWithoutResult(status ->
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
                    }));
                }
            }
        }
        return orderRepository.findAllByOwnerIdOrderByCreatedAtDesc(ownerId).stream()
                .map(this::mapOrder)
                .toList();
    }

    public int reconcileAllNonTerminalOrders() {
        if (!gatewayProvider.isConfigured()) {
            return 0;
        }
        reconcilePendingRefunds(refundRepository.findAllByStatusIn(PENDING_REFUNDS));
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        List<PaymentOrder> openOrders = orderRepository.findAllByProviderClosedFalseAndStatusInOrderByCreatedAtAsc(
                GatewayPaymentStatus.POSSIBLY_PAYABLE);
        int updated = 0;
        for (PaymentOrder order : openOrders) {
            try {
                PaymentGatewayProvider.GatewayTransactionResult remote =
                        gatewayProvider.retrieveTransaction(order.getMerchantTxnId());
                if (matchesOrder(order, remote)) {
                    transaction.executeWithoutResult(status -> applyProviderOutcome(order, remote, "SCHEDULED_RECONCILIATION"));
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

    private PaymentOrder lockOrderWithInvoice(UUID orderId) {
        UUID invoiceId = orderRepository.findInvoiceId(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Payment order not found"));
        invoiceService.lockInvoice(invoiceId);
        PaymentOrder order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Payment order not found"));
        // A caller may have loaded this entity before waiting for the invoice lock.
        entityManager.refresh(order, LockModeType.PESSIMISTIC_WRITE);
        return order;
    }

    private boolean needsProviderVerification(PaymentOrder order) {
        return !order.isProviderClosed() && GatewayPaymentStatus.POSSIBLY_PAYABLE.contains(order.getStatus());
    }

    private boolean matchesOrder(PaymentOrder order, PaymentGatewayProvider.GatewayTransactionResult remote) {
        return remote != null && remote.found() && order.getMerchantTxnId().equals(remote.merchantTxnId());
    }

    private boolean isProviderClosed(PaymentGatewayProvider.GatewayTransactionResult remote) {
        // An unsuccessful payment attempt can still leave the hosted checkout usable.
        return Set.of("expired", "payment_link_expired")
                .contains(remote.rawStatus() == null ? "" : remote.rawStatus().trim().toLowerCase(Locale.ROOT));
    }

    private PaymentOrder applyProviderOutcome(PaymentOrder order, PaymentGatewayProvider.GatewayTransactionResult remote,
                                              String source) {
        PaymentOrder updated = applyGatewayOutcomeLocked(order.getId(), remote.mappedStatus(),
                remote.providerPaymentId(), remote.bankRefNum(), remote.amountRupees(), remote.providerMode(),
                remote.errorMessage(), remote.settlementStatus(), remote.settlementReference(), source);
        if (isProviderClosed(remote) && updated.getPaymentId() == null) {
            updated.setProviderClosed(true);
        }
        return updated;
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
        PaymentOrder order = lockOrderWithInvoice(orderId);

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
            RentInvoice invoice = invoiceService.lockInvoice(order.getInvoiceId());
            long outstanding = resolveInvoiceTotalPaise(invoice) - resolveInvoicePaidPaise(invoice);
            if (order.isProviderClosed() || invoice.getStatus() == InvoiceStatus.CANCELLED
                    || outstanding != order.getAmountPaise()) {
                throw new ConflictException("Gateway payment requires reconciliation because the checkout is stale");
            }
            if (incomingAmountRupees == null) {
                throw new ConflictException("Gateway payment amount could not be verified");
            }
            if (incomingAmountRupees.compareTo(MoneyUtils.toRupees(order.getAmountPaise())) != 0) {
                recordAudit(order, Role.OWNER, order.getOwnerId(), "GATEWAY_AMOUNT_MISMATCH",
                        order.getStatus().name(), GatewayPaymentStatus.FAILED.name(),
                        "ExpectedPaise=" + order.getAmountPaise() + ", ReceivedRupees=" + incomingAmountRupees);
                order.setStatus(GatewayPaymentStatus.FAILED);
                order.setSettlementStatus(GatewaySettlementStatus.NOT_APPLICABLE);
                order.setFailureReason("Gateway amount mismatch detected during backend verification");
                PaymentOrder failedOrder = orderRepository.save(order);
                automatedNotificationService.notifyGatewayFailure(failedOrder);
                return failedOrder;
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
            RentInvoice updatedInvoice = invoiceService.applyGatewayPayment(order.getInvoiceId(), order.getOwnerId(), paidRupees);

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

        boolean canResumeCheckout = !order.isProviderClosed() && !isTerminalStatus(order.getStatus())
                && invoice != null && invoice.getStatus() != InvoiceStatus.CANCELLED
                && resolveInvoiceTotalPaise(invoice) - resolveInvoicePaidPaise(invoice) == order.getAmountPaise();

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
                .checkoutUrl(canResumeCheckout ? order.getCheckoutUrl() : null)
                .upiIntentUrl(canResumeCheckout ? order.getUpiIntentUrl() : null)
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
