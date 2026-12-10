package com.pgmanagement.saas.modules.payment.dto.response;

import com.pgmanagement.saas.modules.invoice.dto.response.InvoiceItemResponse;
import com.pgmanagement.saas.modules.invoice.entity.InvoiceStatus;
import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentMethod;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class GatewayPaymentSummaryResponse {

    private UUID invoiceId;
    private String invoiceNumber;
    private LocalDate billingMonth;
    private LocalDate dueDate;
    private InvoiceStatus invoiceStatus;

    private String residentName;
    private String residentPhone;
    private String propertyName;
    private int floorNumber;
    private String roomNumber;
    private String bedCode;
    private String ownerBusinessName;

    private long rentAmountPaise;
    private long additionalChargesPaise;
    private long penaltyFeePaise;
    private long totalAmountPaise;
    private long paidAmountPaise;
    private long outstandingAmountPaise;

    private BigDecimal rentAmount;
    private BigDecimal additionalCharges;
    private BigDecimal penaltyFee;
    private BigDecimal totalAmount;
    private BigDecimal paidAmount;
    private BigDecimal outstandingAmount;
    private String currency;

    private List<InvoiceItemResponse> items;
    private String provider;
    private boolean gatewayConfigured;
    private boolean slicesMarketplaceEnabled;
    private boolean ownerSplitConfigured;
    private boolean seamlessUpiEnabled;
    private List<GatewayPaymentMethod> supportedMethods;
    private String paymentReferenceHint;
}
