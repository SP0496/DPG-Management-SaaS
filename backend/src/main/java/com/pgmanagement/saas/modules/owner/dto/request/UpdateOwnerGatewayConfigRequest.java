package com.pgmanagement.saas.modules.owner.dto.request;

import com.pgmanagement.saas.modules.owner.entity.GatewayKycStatus;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class UpdateOwnerGatewayConfigRequest {

    @Size(max = 120, message = "Sub-merchant ID cannot exceed 120 characters")
    private String gatewaySubMerchantId;

    @Size(max = 120, message = "Slices split label cannot exceed 120 characters")
    private String gatewaySplitLabel;

    private GatewayKycStatus gatewayKycStatus;

    private Boolean gatewaySlicesEnabled;

    @Size(max = 1000, message = "Onboarding notes cannot exceed 1000 characters")
    private String gatewayOnboardingNotes;
}
