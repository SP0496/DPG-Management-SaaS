package com.pgmanagement.saas.modules.notification.service;

import com.pgmanagement.saas.modules.notification.dto.request.RegisterDeviceTokenRequest;
import com.pgmanagement.saas.modules.notification.entity.DeviceToken;
import com.pgmanagement.saas.modules.notification.repository.DeviceTokenRepository;
import com.pgmanagement.saas.shared.exception.ConflictException;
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
class DeviceTokenOwnershipTest {

    @Mock DeviceTokenRepository tokens;
    @InjectMocks NotificationService service;

    private final UUID first = UUID.randomUUID();
    private final UUID second = UUID.randomUUID();

    private RegisterDeviceTokenRequest request() {
        RegisterDeviceTokenRequest request = new RegisterDeviceTokenRequest();
        request.setToken("test-token");
        return request;
    }

    @Test
    void activeTokenCannotBeTakenByAnotherAccount() {
        DeviceToken token = DeviceToken.builder().userId(first).token("test-token").build();
        when(tokens.findByToken("test-token")).thenReturn(Optional.of(token));

        assertThrows(ConflictException.class, () -> service.registerDeviceToken(second, request()));

        assertEquals(first, token.getUserId());
        verify(tokens, never()).save(any());
    }

    @Test
    void releasedTokenCanMoveToAnotherAccount() {
        DeviceToken token = DeviceToken.builder().userId(first).token("test-token").active(false).build();
        when(tokens.findByToken("test-token")).thenReturn(Optional.of(token));

        service.registerDeviceToken(second, request());

        assertEquals(second, token.getUserId());
        assertTrue(token.isActive());
        verify(tokens).save(token);
    }
}
