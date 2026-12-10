package com.pgmanagement.saas.modules.owner.dto.response;

import com.pgmanagement.saas.modules.owner.entity.GatewayKycStatus;
import lombok.Builder;
import lombok.Data;

import java.util.List;

@Data
@Builder
public class OwnerGatewayStatusResponse {

    private String provider;
    private String environment;
    private boolean gatewayConfigured;
    private boolean slicesMarketplaceEnabled;
    private boolean subMerchantEnabled;
    private String gatewaySubMerchantId;
    private String gatewaySplitLabel;
    private GatewayKycStatus gatewayKycStatus;
    private boolean gatewaySlicesEnabled;
    private String gatewayOnboardingNotes;
    private String bankAccountHolder;
    private String bankName;
    private String bankAccountMasked;
    private String bankIfscCode;
    private List<String> prerequisites;
}
