package com.pgmanagement.saas.modules.owner.service;

import com.pgmanagement.saas.modules.owner.dto.request.UpdateOwnerGatewayConfigRequest;
import com.pgmanagement.saas.modules.owner.dto.request.UpsertOwnerProfileRequest;
import com.pgmanagement.saas.modules.owner.dto.response.OwnerGatewayStatusResponse;
import com.pgmanagement.saas.modules.owner.dto.response.OwnerProfileResponse;
import com.pgmanagement.saas.modules.owner.entity.GatewayKycStatus;
import com.pgmanagement.saas.modules.owner.entity.OnboardingStatus;
import com.pgmanagement.saas.modules.owner.entity.OwnerProfile;
import com.pgmanagement.saas.modules.owner.repository.OwnerProfileRepository;
import com.pgmanagement.saas.modules.payment.gateway.PaymentGatewayProperties;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OwnerService {

    private final OwnerProfileRepository ownerProfileRepository;
    private final PaymentGatewayProperties paymentGatewayProperties;

    @Transactional
    public void initializeProfileForOwner(User ownerUser, String businessName) {
        if (ownerProfileRepository.existsByUserId(ownerUser.getId())) {
            return;
        }
        String resolvedName = (businessName != null && !businessName.isBlank())
                ? businessName.trim()
                : ownerUser.getFullName() + " PG";

        OwnerProfile profile = OwnerProfile.builder()
                .userId(ownerUser.getId())
                .businessName(resolvedName)
                .supportPhone(ownerUser.getPhone())
                .supportEmail(ownerUser.getEmail())
                .onboardingStatus(OnboardingStatus.NOT_STARTED)
                .build();
        ownerProfileRepository.save(profile);
    }

    @Transactional(readOnly = true)
    public OwnerProfileResponse getMyProfile(UUID ownerUserId) {
        OwnerProfile profile = ownerProfileRepository.findByUserId(ownerUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Owner profile not found"));
        return OwnerProfileResponse.from(profile);
    }

    @Transactional
    public OwnerProfileResponse updateMyProfile(UUID ownerUserId, UpsertOwnerProfileRequest request) {
        OwnerProfile profile = ownerProfileRepository.findByUserId(ownerUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Owner profile not found"));

        profile.setBusinessName(request.getBusinessName().trim());
        profile.setGstNumber(trimOrNull(request.getGstNumber()));
        profile.setPanNumber(trimOrNull(request.getPanNumber()));
        profile.setSupportPhone(trimOrNull(request.getSupportPhone()));
        profile.setSupportEmail(trimOrNull(request.getSupportEmail()));
        profile.setAddress(trimOrNull(request.getAddress()));
        profile.setCity(trimOrNull(request.getCity()));
        profile.setState(trimOrNull(request.getState()));
        profile.setPostalCode(trimOrNull(request.getPostalCode()));
        if (request.getUpiId() != null) {
            profile.setUpiId(trimOrNull(request.getUpiId()));
        }
        if (request.getUpiPayeeName() != null) {
            profile.setUpiPayeeName(trimOrNull(request.getUpiPayeeName()));
        }
        if (request.getBankAccountHolder() != null) {
            profile.setBankAccountHolder(trimOrNull(request.getBankAccountHolder()));
        }
        if (request.getBankName() != null) {
            profile.setBankName(trimOrNull(request.getBankName()));
        }
        if (request.getBankAccountNumber() != null) {
            profile.setBankAccountNumber(trimOrNull(request.getBankAccountNumber()));
        }
        if (request.getBankIfscCode() != null) {
            String trimmedIfsc = trimOrNull(request.getBankIfscCode());
            profile.setBankIfscCode(trimmedIfsc == null ? null : trimmedIfsc.toUpperCase());
        }

        return OwnerProfileResponse.from(ownerProfileRepository.save(profile));
    }

    @Transactional(readOnly = true)
    public OwnerGatewayStatusResponse getGatewayStatus(UUID ownerUserId) {
        OwnerProfile profile = ownerProfileRepository.findByUserId(ownerUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Owner profile not found"));
        return buildGatewayStatus(profile);
    }

    @Transactional
    public OwnerGatewayStatusResponse updateGatewayConfig(UUID ownerUserId, UpdateOwnerGatewayConfigRequest request) {
        OwnerProfile profile = ownerProfileRepository.findByUserId(ownerUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Owner profile not found"));

        profile.setGatewayProvider("EASEBUZZ");
        if (request.getGatewaySubMerchantId() != null) {
            profile.setGatewaySubMerchantId(trimOrNull(request.getGatewaySubMerchantId()));
        }
        if (request.getGatewaySplitLabel() != null) {
            profile.setGatewaySplitLabel(trimOrNull(request.getGatewaySplitLabel()));
        }
        if (request.getGatewayKycStatus() != null) {
            profile.setGatewayKycStatus(request.getGatewayKycStatus());
        } else if ((profile.getGatewaySplitLabel() != null || profile.getGatewaySubMerchantId() != null)
                && profile.getGatewayKycStatus() == GatewayKycStatus.NOT_STARTED) {
            profile.setGatewayKycStatus(GatewayKycStatus.PENDING_ONBOARDING);
        }
        if (request.getGatewaySlicesEnabled() != null) {
            profile.setGatewaySlicesEnabled(request.getGatewaySlicesEnabled());
        }
        if (request.getGatewayOnboardingNotes() != null) {
            profile.setGatewayOnboardingNotes(trimOrNull(request.getGatewayOnboardingNotes()));
        }

        return buildGatewayStatus(ownerProfileRepository.save(profile));
    }

    private OwnerGatewayStatusResponse buildGatewayStatus(OwnerProfile profile) {
        PaymentGatewayProperties.Easebuzz cfg = paymentGatewayProperties.getEasebuzz();
        List<String> prerequisites = new ArrayList<>();
        if (!cfg.isConfigured()) {
            prerequisites.add("Configure Easebuzz sandbox/live Key & Salt on backend");
        }
        if (!cfg.isSlicesEnabled()) {
            prerequisites.add("Activate Easebuzz Slices marketplace split payments on platform merchant account");
        }
        if (profile.getPanNumber() == null || profile.getPanNumber().isBlank()) {
            prerequisites.add("Complete Owner PAN verification in Owner Profile");
        }
        if (profile.getBankAccountNumber() == null || profile.getBankIfscCode() == null) {
            prerequisites.add("Add Owner Settlement Bank Account & IFSC in Owner Profile");
        }
        if (profile.getGatewaySplitLabel() == null && profile.getGatewaySubMerchantId() == null) {
            prerequisites.add("Assign Easebuzz Slices Split Label or Sub-Merchant ID after Easebuzz underwriting approval");
        }

        return OwnerGatewayStatusResponse.builder()
                .provider("EASEBUZZ")
                .environment(cfg.isProduction() ? "PRODUCTION" : "SANDBOX")
                .gatewayConfigured(cfg.isConfigured())
                .slicesMarketplaceEnabled(cfg.isSlicesEnabled())
                .subMerchantEnabled(cfg.isSubMerchantEnabled())
                .gatewaySubMerchantId(profile.getGatewaySubMerchantId())
                .gatewaySplitLabel(profile.getGatewaySplitLabel())
                .gatewayKycStatus(profile.getGatewayKycStatus())
                .gatewaySlicesEnabled(profile.isGatewaySlicesEnabled())
                .gatewayOnboardingNotes(profile.getGatewayOnboardingNotes())
                .bankAccountHolder(profile.getBankAccountHolder())
                .bankName(profile.getBankName())
                .bankAccountMasked(maskAccount(profile.getBankAccountNumber()))
                .bankIfscCode(profile.getBankIfscCode())
                .prerequisites(prerequisites)
                .build();
    }

    private String maskAccount(String acct) {
        if (acct == null || acct.isBlank()) {
            return null;
        }
        String trimmed = acct.trim();
        if (trimmed.length() <= 4) {
            return "****" + trimmed;
        }
        return "****" + trimmed.substring(trimmed.length() - 4);
    }

    private String trimOrNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}
