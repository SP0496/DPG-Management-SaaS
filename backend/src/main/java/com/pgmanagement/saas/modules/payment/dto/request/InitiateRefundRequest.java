package com.pgmanagement.saas.modules.payment.dto.request;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;

@Data
public class InitiateRefundRequest {

    @DecimalMin(value = "1.00", message = "Refund amount must be at least INR 1.00")
    private BigDecimal amount;

    @NotBlank(message = "Refund reason is required")
    @Size(min = 3, max = 500, message = "Refund reason must be between 3 and 500 characters")
    private String reason;
}
