package com.pgmanagement.saas.modules.resident.service;

import com.pgmanagement.saas.modules.notification.service.NotificationService;
import com.pgmanagement.saas.modules.resident.dto.request.OnboardResidentRequest;
import com.pgmanagement.saas.modules.resident.entity.ResidentProfile;
import com.pgmanagement.saas.modules.resident.repository.ResidentProfileRepository;
import com.pgmanagement.saas.modules.users.entity.Role;
import com.pgmanagement.saas.modules.users.entity.User;
import com.pgmanagement.saas.modules.users.repository.UserRepository;
import com.pgmanagement.saas.shared.exception.ForbiddenException;
import com.pgmanagement.saas.shared.security.SecurityProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ResidentConsentTest {

    @Mock ResidentProfileRepository profiles;
    @Mock UserRepository users;
    @Mock SecurityProperties security;
    @Mock NotificationService notifications;
    @Mock ResidentInvitationService invitations;
    @InjectMocks ResidentService service;

    private final UUID ownerId = UUID.randomUUID();
    private final UUID userId = UUID.randomUUID();

    @Test
    void existingUnassignedResidentIsOnlyInvited() {
        User user = User.builder().phone("+919876543210").fullName("Real Name").role(Role.RESIDENT).build();
        user.setId(userId);
        ResidentProfile profile = ResidentProfile.builder().userId(userId).kycVerified(true).build();
        OnboardResidentRequest request = mock(OnboardResidentRequest.class);
        when(request.getPhone()).thenReturn("+919876543210");
        when(users.findByPhone("+919876543210")).thenReturn(Optional.of(user));
        when(profiles.findLockedByUserId(userId)).thenReturn(Optional.of(profile));

        assertThrows(ResidentService.InvitationPending.class, () -> service.onboardResident(ownerId, request));

        assertNull(profile.getOwnerId());
        assertEquals("Real Name", user.getFullName());
        assertTrue(profile.isKycVerified());
        verify(invitations).inviteUnassignedResident(ownerId, profile);
        verify(users, never()).save(any());
        verify(profiles, never()).save(any());
    }

    @Test
    void bookingPathCannotClaimUnassignedResident() {
        User user = User.builder().role(Role.RESIDENT).build();
        ResidentProfile profile = ResidentProfile.builder().userId(userId).build();
        when(users.findById(userId)).thenReturn(Optional.of(user));
        when(profiles.findLockedByUserId(userId)).thenReturn(Optional.of(profile));

        assertThrows(ForbiddenException.class, () -> service.validateAndAssignResidentToOwner(userId, ownerId));

        assertNull(profile.getOwnerId());
        verify(profiles, never()).save(any());
    }
}
