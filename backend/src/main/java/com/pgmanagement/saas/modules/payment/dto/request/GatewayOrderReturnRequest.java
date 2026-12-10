package com.pgmanagement.saas.modules.payment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class GatewayOrderReturnRequest {

    @NotBlank(message = "Outcome hint is required")
    @Size(max = 30)
    private String outcomeHint;

    @Size(max = 500)
    private String reason;
}
