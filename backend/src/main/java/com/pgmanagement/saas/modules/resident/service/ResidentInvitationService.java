package com.pgmanagement.saas.modules.resident.service;

import com.pgmanagement.saas.modules.notification.entity.NotificationType;
import com.pgmanagement.saas.modules.notification.service.NotificationService;
import com.pgmanagement.saas.modules.property.service.PropertyService;
import com.pgmanagement.saas.modules.resident.dto.request.CreateInvitationRequest;
import com.pgmanagement.saas.modules.resident.dto.response.ResidentInvitationResponse;
import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.entity.ResidentInvitation;
import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.resident.repository.ResidentInvitationRepository;
import com.pgmanagement.saas.modules.resident.repository.ResidentProfileRepository;
import com.pgmanagement.saas.modules.resident.whatsapp.WhatsAppProvider;
import com.pgmanagement.saas.modules.room.entity.BedStatus;
import com.pgmanagement.saas.modules.room.repository.BedRepository;
import com.pgmanagement.saas.modules.room.repository.RoomRepository;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import com.pgmanagement.saas.shared.dto.PagedResponse;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ConflictException;
import com.pgmanagement.saas.shared.exception.ForbiddenException;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import com.pgmanagement.saas.shared.util.PhoneNumberUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ResidentInvitationService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    @Value("${INVITATION_EXPIRY_MINUTES:4320}")
    private int expiryMinutes;

    private final ObjectProvider<WhatsAppProvider> providers;
    private final NotificationService notifications;
    private final RoomRepository rooms;
    private final BedRepository beds;

    private final ResidentInvitationRepository invitationRepository;
    private final ResidentProfileRepository residentProfileRepository;
    private final UserRepository userRepository;
    private final PropertyService propertyService;

    @Transactional
    public ResidentInvitationResponse createInvitation(
            UUID ownerId,
            UUID residentProfileId,
            CreateInvitationRequest request) {
        ResidentProfile profile = residentProfileRepository.findLockedByIdAndOwnerId(residentProfileId, ownerId)
                .orElseThrow(() -> new ResourceNotFoundException("Resident not found for this owner"));
        return issue(ownerId, profile, request == null ? new CreateInvitationRequest() : request, null);
    }

    @Transactional
    public void inviteUnassignedResident(UUID ownerId, ResidentProfile profile) {
        if (profile.getOwnerId() != null) {
            throw new ConflictException("Resident is already onboarded");
        }
        issue(ownerId, profile, new CreateInvitationRequest(), null);
    }

    @Transactional
    public ResidentInvitationResponse resend(UUID ownerId, UUID invitationId) {
        UUID userId = invitationRepository.findResidentId(invitationId, ownerId)
                .orElseThrow(() -> new ResourceNotFoundException("Invitation not found"));
        ResidentProfile profile = residentProfileRepository.findLockedByUserId(userId)
                .filter(p -> p.getOwnerId() == null || p.getOwnerId().equals(ownerId))
                .orElseThrow(() -> new ResourceNotFoundException("Resident not found for this owner"));
        return issue(ownerId, profile, new CreateInvitationRequest(), invitationId);
    }

    private ResidentInvitationResponse issue(UUID ownerId, ResidentProfile profile, CreateInvitationRequest request, UUID resendId) {
        WhatsAppProvider provider = providers.getIfAvailable();
        if (provider == null) {
            throw new ServiceUnavailableException("WhatsApp invitations are not configured");
        }
        User resident = userRepository.findById(profile.getUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Resident user account not found"));
        if (resident.getRole() != Role.RESIDENT || !resident.isActive()) {
            throw new BadRequestException("Only active resident accounts can be invited");
        }

        String phone = PhoneNumberUtils.normalizeIndianE164(resident.getPhone());
        Instant now = Instant.now();
        ResidentInvitation previous = invitationRepository.findFirstByPhoneOrderByCreatedAtDesc(phone).orElse(null);
        if (resendId != null) {
            if (previous == null || !previous.getId().equals(resendId) || !previous.getOwnerId().equals(ownerId)
                    || !previous.getResidentUserId().equals(resident.getId())
                    || (!previous.getStatus().isOpen() && previous.getStatus() != InvitationStatus.EXPIRED
                    && previous.getStatus() != InvitationStatus.FAILED)) {
                throw new ConflictException("This invitation cannot be resent");
            }
            request.setPropertyId(previous.getPropertyId());
            request.setRoomId(previous.getRoomId());
            request.setBedId(previous.getBedId());
        }
        if (previous != null) {
            if (previous.getStatus().isOpen() && previous.getExpiresAt().isAfter(now) && resendId == null) {
                throw new ConflictException("An active invitation already exists. Use Resend to replace it.");
            }
            if (previous.getCreatedAt().isAfter(now.minusSeconds(60))
                    || invitationRepository.countByResidentUserIdAndCreatedAtAfter(resident.getId(), now.minusSeconds(3600)) >= 5) {
                throw new ConflictException("Please wait before sending another invitation");
            }
            if (previous.getStatus().isOpen()) {
                previous.setStatus(previous.getExpiresAt().isAfter(now) ? InvitationStatus.CANCELLED : InvitationStatus.EXPIRED);
            }
        }

        if (request.getPropertyId() == null) {
            var owned = propertyService.listOwnerProperties(ownerId);
            // An unassigned resident can be invited without choosing a property.
            if (owned.size() > 1 && profile.getOwnerId() != null) {
                throw new BadRequestException("Select the property for this invitation");
            }
            // Existing owners can onboard profiles before creating their first property.
            if (owned.size() == 1) request.setPropertyId(owned.get(0).getId());
        }
        UUID propertyId = request.getPropertyId();
        UUID roomId = request.getRoomId();
        if (propertyId != null) {
            propertyService.assertActivePropertyOwnedBy(propertyId, ownerId);
        }
        if (roomId != null) {
            rooms.findByIdAndOwnerId(roomId, ownerId)
                    .filter(room -> room.isActive() && room.getPropertyId().equals(propertyId))
                    .orElseThrow(() -> new BadRequestException("Select an active room in this property"));
        }
        if (request.getBedId() != null) {
            beds.findByIdAndOwnerId(request.getBedId(), ownerId)
                    .filter(bed -> bed.getRoomId().equals(roomId) && bed.getPropertyId().equals(propertyId)
                            && bed.getStatus() == BedStatus.VACANT)
                    .orElseThrow(() -> new BadRequestException("Select a vacant bed in this room"));
        }

        int minutes = request.getExpiresInHours() != null ? request.getExpiresInHours() * 60 : expiryMinutes;
        if (minutes < 1 || minutes > 43200) {
            throw new BadRequestException("Invitation expiry must be between 1 minute and 30 days");
        }
        String code = generateSecureInviteCode();
        ResidentInvitation saved = invitationRepository.save(ResidentInvitation.builder()
                .ownerId(ownerId)
                .propertyId(propertyId)
                .roomId(roomId)
                .bedId(request.getBedId())
                .residentUserId(resident.getId())
                .phone(phone)
                .tokenHash(sha256Hex(code))
                .status(InvitationStatus.CREATED)
                .expiresAt(now.plus(minutes, ChronoUnit.MINUTES))
                .build());
        provider.sendInvitation(saved, code);
        notifications.createNotification(resident.getId(), ownerId, "GrihaSutra invitation",
                "Use the invitation sent to your registered mobile number to join your property.",
                NotificationType.SYSTEM, saved.getId(), "INVITATION", null);
        return mapWithMetadata(saved);
    }

    @Transactional(readOnly = true)
    public List<ResidentInvitationResponse> listInvitationsForOwner(UUID ownerId) {
        return invitationRepository.findAllByOwnerIdOrderByCreatedAtDesc(ownerId)
                .stream()
                .map(inv -> mapWithMetadata(inv))
                .toList();
    }

    @Transactional(readOnly = true)
    public PagedResponse<ResidentInvitationResponse> searchInvitationsForOwner(
            UUID ownerId, UUID propertyId, InvitationStatus status, String search, int page, int size) {
        String normalizedSearch = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);
        List<ResidentInvitationResponse> filtered = invitationRepository
                .findAllByOwnerIdOrderByCreatedAtDesc(ownerId)
                .stream()
                .filter(inv -> propertyId == null || propertyId.equals(inv.getPropertyId()))
                .map(this::mapWithMetadata)
                .filter(inv -> status == null || inv.getStatus() == status
                        || (status == InvitationStatus.PENDING && inv.getStatus().isOpen()))
                .filter(inv -> normalizedSearch.isEmpty()
                        || (inv.getResidentName() != null
                                && inv.getResidentName().toLowerCase(Locale.ROOT).contains(normalizedSearch))
                        || inv.getPhone().toLowerCase(Locale.ROOT).contains(normalizedSearch)
                        || (inv.getPropertyName() != null
                                && inv.getPropertyName().toLowerCase(Locale.ROOT).contains(normalizedSearch)))
                .toList();
        return PagedResponse.ofList(filtered, page, size);
    }

    @Transactional
    public ResidentInvitationResponse revokeInvitation(UUID ownerId, UUID invitationId) {
        ResidentInvitation invitation = invitationRepository.findByIdAndOwnerId(invitationId, ownerId)
                .orElseThrow(() -> new ResourceNotFoundException("Invitation not found for this owner"));
        if (invitation.getStatus() == InvitationStatus.ACCEPTED) {
            throw new ConflictException("Accepted invitation cannot be revoked");
        }
        invitation.setStatus(InvitationStatus.CANCELLED);
        return mapWithMetadata(invitationRepository.save(invitation));
    }

    @Transactional(noRollbackFor = InvalidInvitation.class)
    public ResidentInvitationResponse acceptInvitationAsResident(UUID residentUserId, String rawInviteCode) {
        User user = userRepository.findById(residentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Resident account not found"));
        ResidentInvitation accepted = verifyAndAcceptCode(user, rawInviteCode);
        return mapWithMetadata(accepted);
    }

    @Transactional(noRollbackFor = InvalidInvitation.class)
    public void authorizeResidentLogin(User user, String inviteCode) {
        // Owner onboarding creates the resident record before the first verified sign-in.
        boolean firstLogin = user.getLastLoginAt() == null && user.getFirebaseUid() == null;
        if (inviteCode == null || inviteCode.isBlank()) {
            if (firstLogin) {
                throw new ForbiddenException("Open the invitation from your PG owner before signing in for the first time");
            }
            return;
        }
        verifyAndAcceptCode(user, inviteCode);
    }

    public record Verification(InvitationStatus status, Instant expiresAt) {}

    // Only a rejected code commits the attempt counter. All other errors roll back as usual.
    public static class InvalidInvitation extends BadRequestException {
        public InvalidInvitation() {
            super("Invalid or expired invitation. Check the mobile number and code or request a new invitation.");
        }
    }

    @Transactional(noRollbackFor = InvalidInvitation.class)
    public Verification precheck(String rawPhone, String code) {
        ResidentInvitation invitation = checkCode(PhoneNumberUtils.normalizeIndianE164(rawPhone), code);
        invitation.setStatus(InvitationStatus.VERIFIED);
        return new Verification(invitation.getStatus(), invitation.getExpiresAt());
    }

    private ResidentInvitation checkCode(String phone, String code) {
        ResidentInvitation invitation = invitationRepository.findFirstByPhoneOrderByCreatedAtDesc(phone)
                .orElseThrow(InvalidInvitation::new);
        if (!invitation.getStatus().isOpen()) {
            throw new InvalidInvitation();
        }
        if (!invitation.getExpiresAt().isAfter(Instant.now())) {
            invitation.setStatus(InvitationStatus.EXPIRED);
            throw new InvalidInvitation();
        }
        if (!MessageDigest.isEqual(invitation.getTokenHash().getBytes(StandardCharsets.US_ASCII),
                sha256Hex(code.trim()).getBytes(StandardCharsets.US_ASCII))) {
            invitation.setFailedAttempts(invitation.getFailedAttempts() + 1);
            if (invitation.getFailedAttempts() >= 5) {
                invitation.setStatus(InvitationStatus.FAILED);
            }
            throw new InvalidInvitation();
        }
        if (invitation.getPropertyId() != null) {
            propertyService.assertActivePropertyOwnedBy(invitation.getPropertyId(), invitation.getOwnerId());
        }
        return invitation;
    }

    private ResidentInvitation verifyAndAcceptCode(User user, String code) {
        if (user.getRole() != Role.RESIDENT) {
            throw new ForbiddenException("Only resident accounts can claim resident invitations");
        }
        ResidentInvitation invitation = checkCode(PhoneNumberUtils.normalizeIndianE164(user.getPhone()), code);
        if (!invitation.getResidentUserId().equals(user.getId())) {
            throw new ForbiddenException("Invitation does not match the signed-in account");
        }
        attachResidentProfileToOwnerIfUnassigned(user.getId(), invitation.getOwnerId());
        invitation.setStatus(InvitationStatus.ACCEPTED);
        invitation.setAcceptedAt(Instant.now());
        notifications.createNotification(invitation.getOwnerId(), invitation.getOwnerId(), "Tenant registered",
                "Your tenant has accepted the invitation.", NotificationType.SYSTEM, invitation.getId(), "INVITATION", null);
        return invitation;
    }

    private void attachResidentProfileToOwnerIfUnassigned(UUID residentUserId, UUID ownerId) {
        ResidentProfile profile = residentProfileRepository.findLockedByUserId(residentUserId)
                .orElseGet(() -> ResidentProfile.builder().userId(residentUserId).kycVerified(false).build());
        if (profile.getOwnerId() != null && !profile.getOwnerId().equals(ownerId)) {
            throw new ForbiddenException("Resident account is already assigned to another PG owner");
        }
        profile.setOwnerId(ownerId);
        residentProfileRepository.save(profile);
    }

    private ResidentInvitationResponse mapWithMetadata(ResidentInvitation invitation) {
        InvitationStatus effectiveStatus = (invitation.getStatus().isOpen()
                && invitation.getExpiresAt().isBefore(Instant.now()))
                ? InvitationStatus.EXPIRED
                : invitation.getStatus();

        // Hide account details from an owner the resident is not linked to.
        boolean linked = residentProfileRepository.findByUserId(invitation.getResidentUserId())
                .map(p -> invitation.getOwnerId().equals(p.getOwnerId()))
                .orElse(false);
        String residentName = linked
                ? userRepository.findById(invitation.getResidentUserId()).map(User::getFullName).orElse(null)
                : null;
        String propertyName = invitation.getPropertyId() != null
                ? propertyService.findEntityForRead(invitation.getPropertyId()).getName()
                : null;

        return ResidentInvitationResponse.builder()
                .id(invitation.getId())
                .ownerId(invitation.getOwnerId())
                .propertyId(invitation.getPropertyId())
                .propertyName(propertyName)
                .residentUserId(linked ? invitation.getResidentUserId() : null)
                .residentName(residentName)
                .phone(invitation.getPhone())
                .deliveryStatus(invitation.getDeliveryStatus())
                .roomId(invitation.getRoomId())
                .bedId(invitation.getBedId())
                .status(effectiveStatus)
                .expiresAt(invitation.getExpiresAt())
                .acceptedAt(invitation.getAcceptedAt())
                .createdAt(invitation.getCreatedAt())
                .build();
    }

    private String generateSecureInviteCode() {
        byte[] bytes = new byte[18];
        SECURE_RANDOM.nextBytes(bytes);
        return "PGI-" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
