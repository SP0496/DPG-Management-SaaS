package com.pgmanagement.saas.modules.resident.service;

import com.pgmanagement.saas.modules.notification.entity.NotificationType;
import com.pgmanagement.saas.modules.notification.service.NotificationService;
import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.entity.ResidentProfile.KycStatus;
import com.pgmanagement.saas.modules.resident.dto.request.OnboardResidentRequest;
import com.pgmanagement.saas.modules.resident.dto.request.UpsertResidentProfileRequest;
import com.pgmanagement.saas.modules.resident.dto.response.ResidentProfileResponse;
import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.resident.repository.ResidentProfileRepository;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import com.pgmanagement.saas.shared.dto.PagedResponse;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ConflictException;
import com.pgmanagement.saas.shared.exception.ForbiddenException;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import com.pgmanagement.saas.shared.security.SecurityProperties;
import com.pgmanagement.saas.shared.util.PhoneNumberUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ResidentService {

    private final ResidentProfileRepository residentProfileRepository;
    private final UserRepository userRepository;
    private final SecurityProperties securityProperties;
    private final NotificationService notifications;

    @Transactional
    public void initializeProfileForResident(User residentUser) {
        if (residentProfileRepository.existsByUserId(residentUser.getId())) {
            return;
        }
        ResidentProfile profile = ResidentProfile.builder()
                .userId(residentUser.getId())
                .kycVerified(false)
                .build();
        residentProfileRepository.save(profile);
    }

    @Transactional(readOnly = true)
    public ResidentProfileResponse getMyProfile(UUID residentUserId) {
        ResidentProfile profile = residentProfileRepository.findByUserId(residentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Resident profile not found"));
        User user = userRepository.findById(residentUserId).orElse(null);
        return ResidentProfileResponse.from(profile, user);
    }

    @Transactional
    public ResidentProfileResponse updateMyProfile(UUID residentUserId, UpsertResidentProfileRequest request) {
        ResidentProfile profile = residentProfileRepository.findLockedByUserId(residentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Resident profile not found"));

        // Personal information and KYC are edited on separate screens.
        if (request.getEmergencyContactName() != null) profile.setEmergencyContactName(trimOrNull(request.getEmergencyContactName()));
        if (request.getEmergencyContactPhone() != null) profile.setEmergencyContactPhone(trimOrNull(request.getEmergencyContactPhone()));
        if (request.getPermanentAddress() != null) profile.setPermanentAddress(trimOrNull(request.getPermanentAddress()));
        if (request.getOccupation() != null) profile.setOccupation(trimOrNull(request.getOccupation()));

        if (request.getIdProofType() != null || request.getIdProofLast4() != null) {
            String type = trimOrNull(request.getIdProofType());
            String last4 = trimOrNull(request.getIdProofLast4());
            if (type == null || last4 == null) {
                throw new BadRequestException("Submit the document type and last four characters together");
            }
            boolean changed = !Objects.equals(type, profile.getIdProofType()) || !Objects.equals(last4, profile.getIdProofLast4());
            if (profile.isKycVerified() && changed) {
                throw new ConflictException("Verified identity details cannot be edited");
            }
            if (changed || profile.getKycStatus() == KycStatus.REJECTED) {
                profile.setIdProofType(type);
                profile.setIdProofLast4(last4);
                profile.setKycRejectionReason(null);
                if (profile.getOwnerId() != null) {
                    notifications.createNotification(profile.getOwnerId(), profile.getOwnerId(), "KYC submitted",
                            "A tenant submitted identity details for your review.", NotificationType.SYSTEM,
                            profile.getId(), "KYC", null);
                }
            }
        }
        ResidentProfile saved = residentProfileRepository.save(profile);
        User user = userRepository.findById(residentUserId).orElse(null);
        return ResidentProfileResponse.from(saved, user);
    }

    @Transactional
    public ResidentProfileResponse onboardResident(UUID ownerId, OnboardResidentRequest request) {
        String normalizedEmail = trimToLowerOrNull(request.getEmail());
        String normalizedPhone = PhoneNumberUtils.normalizeIndianE164(request.getPhone());

        Optional<User> existingByPhone = userRepository.findByPhone(normalizedPhone);
        if (existingByPhone.isPresent()) {
            User existingUser = existingByPhone.get();
            if (existingUser.getRole() != Role.RESIDENT) {
                throw new ConflictException("This phone number belongs to a PG owner account");
            }
            final UUID residentUserId = existingUser.getId();
            ResidentProfile existingProfile = residentProfileRepository.findLockedByUserId(residentUserId)
                    .orElseGet(() -> ResidentProfile.builder().userId(residentUserId).kycVerified(false).build());
            if (existingProfile.getOwnerId() != null) {
                throw new ConflictException("A resident with this phone number is already onboarded");
            }
            existingUser.setFullName(request.getFullName().trim());
            if (existingUser.getEmail() == null && normalizedEmail != null
                    && !userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
                existingUser.setEmail(normalizedEmail);
            }
            existingUser = userRepository.save(existingUser);

            existingProfile.setOwnerId(ownerId);
            applyOptionalProfileFields(existingProfile, request);
            ResidentProfile savedProfile = residentProfileRepository.save(existingProfile);
            return ResidentProfileResponse.from(savedProfile, existingUser);
        }

        if (securityProperties.normalizedOwnerPhones().contains(normalizedPhone)) {
            throw new ConflictException("This phone number is reserved for Owner registration");
        }
        if (normalizedEmail != null && userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ConflictException("A user with this email already exists");
        }

        User residentUser = User.builder()
                .email(normalizedEmail)
                .phone(normalizedPhone)
                .fullName(request.getFullName().trim())
                .role(Role.RESIDENT)
                .active(true)
                .accountNonLocked(true)
                .build();
        residentUser = userRepository.save(residentUser);

        ResidentProfile profile = ResidentProfile.builder()
                .userId(residentUser.getId())
                .ownerId(ownerId)
                .kycVerified(false)
                .build();
        applyOptionalProfileFields(profile, request);
        profile = residentProfileRepository.save(profile);
        return ResidentProfileResponse.from(profile, residentUser);
    }

    @Transactional(readOnly = true)
    public List<ResidentProfileResponse> listResidentsByOwner(UUID ownerId) {
        return residentProfileRepository.listWithAccounts(ownerId).stream()
                .map(row -> ResidentProfileResponse.from(row.getProfile(), row.getAccount()))
                .toList();
    }

    private static final List<InvitationStatus> OPEN_STATUSES = Arrays.stream(InvitationStatus.values())
            .filter(InvitationStatus::isOpen).toList();

    @Transactional(readOnly = true)
    public PagedResponse<ResidentProfileResponse> searchResidentsByOwner(
            UUID ownerId, UUID propertyId, boolean unassignedOnly, Boolean kycVerified, String search, int page, int size) {
        var residents = residentProfileRepository.search(ownerId, propertyId, unassignedOnly, kycVerified,
                search == null ? "" : search.trim().toLowerCase(Locale.ROOT), OPEN_STATUSES, Instant.now(),
                PagedResponse.request(page, size));
        return PagedResponse.from(residents, row -> ResidentProfileResponse.from(row.getProfile(), row.getAccount()));
    }

    private void applyOptionalProfileFields(ResidentProfile profile, OnboardResidentRequest request) {
        profile.setEmergencyContactName(trimOrNull(request.getEmergencyContactName()));
        profile.setEmergencyContactPhone(trimOrNull(request.getEmergencyContactPhone()));
        profile.setPermanentAddress(trimOrNull(request.getPermanentAddress()));
        profile.setIdProofType(trimOrNull(request.getIdProofType()));
        profile.setIdProofLast4(trimOrNull(request.getIdProofLast4()));
        profile.setOccupation(trimOrNull(request.getOccupation()));
    }

    @Transactional(readOnly = true)
    public ResidentProfileResponse getResidentForOwner(UUID residentProfileId, UUID ownerId) {
        ResidentProfile profile = residentProfileRepository.findByIdAndOwnerId(residentProfileId, ownerId)
                .orElseThrow(() -> new ResourceNotFoundException("Resident not found for this owner"));
        User user = userRepository.findById(profile.getUserId()).orElse(null);
        return ResidentProfileResponse.from(profile, user);
    }

    @Transactional
    public ResidentProfileResponse verifyResidentKyc(UUID residentProfileId, UUID ownerId) {
        return reviewKyc(residentProfileId, ownerId, null);
    }

    @Transactional
    public ResidentProfileResponse rejectResidentKyc(UUID residentProfileId, UUID ownerId, String reason) {
        return reviewKyc(residentProfileId, ownerId, reason.trim());
    }

    private ResidentProfileResponse reviewKyc(UUID residentProfileId, UUID ownerId, String reason) {
        ResidentProfile profile = residentProfileRepository.findLockedByIdAndOwnerId(residentProfileId, ownerId)
                .orElseThrow(() -> new ResourceNotFoundException("Resident not found for this owner"));
        if (profile.getKycStatus() != KycStatus.PENDING) {
            throw new ConflictException("Only a pending KYC submission can be reviewed");
        }
        profile.setKycVerified(reason == null);
        profile.setKycRejectionReason(reason);
        notifications.createNotification(profile.getUserId(), ownerId, "KYC update",
                reason == null ? "Your property owner verified your KYC." : "Please review the requested KYC corrections.",
                NotificationType.SYSTEM, profile.getId(), "KYC", null);
        return ResidentProfileResponse.from(profile, userRepository.findById(profile.getUserId()).orElse(null));
    }

    @Transactional
    public ResidentProfile validateAndAssignResidentToOwner(UUID residentUserId, UUID ownerId) {
        User user = userRepository.findById(residentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Resident user account not found"));
        if (user.getRole() != Role.RESIDENT) {
            throw new BadRequestException("Specified user does not have the RESIDENT role");
        }
        ResidentProfile profile = residentProfileRepository.findLockedByUserId(residentUserId)
                .orElseGet(() -> ResidentProfile.builder()
                        .userId(residentUserId)
                        .ownerId(ownerId)
                        .build());

        if (profile.getOwnerId() != null && !profile.getOwnerId().equals(ownerId)) {
            throw new ForbiddenException("Resident belongs to another PG owner tenant");
        }
        profile.setOwnerId(ownerId);
        return residentProfileRepository.save(profile);
    }

    @Transactional(readOnly = true)
    public Optional<UUID> findOwnerIdForResident(UUID residentUserId) {
        return residentProfileRepository.findByUserId(residentUserId)
                .map(ResidentProfile::getOwnerId);
    }

    private String trimOrNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }

    private String trimToLowerOrNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim().toLowerCase();
    }
}
