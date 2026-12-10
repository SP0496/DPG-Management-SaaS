package com.pgmanagement.saas.modules.payment.dto.request;

import com.pgmanagement.saas.modules.payment.entity.GatewayPaymentMethod;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.UUID;

@Data
public class CreateGatewayOrderRequest {

    @NotNull(message = "Invoice ID is required")
    private UUID invoiceId;

    @NotNull(message = "Payment method is required")
    private GatewayPaymentMethod paymentMethod;

    @Size(max = 40, message = "UPI app identifier cannot exceed 40 characters")
    private String upiApp;

    @NotBlank(message = "Idempotency key is required")
    @Size(min = 6, max = 120, message = "Idempotency key must be between 6 and 120 characters")
    private String idempotencyKey;
}
