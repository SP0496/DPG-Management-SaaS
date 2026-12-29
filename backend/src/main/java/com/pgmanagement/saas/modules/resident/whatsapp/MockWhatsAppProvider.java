package com.pgmanagement.saas.modules.resident.whatsapp;

import com.pgmanagement.saas.modules.resident.entity.DeliveryStatus;
import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.entity.ResidentInvitation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Component
@Profile("(dev | test) & !prod & !production")
@ConditionalOnProperty(name = "app.whatsapp.provider", havingValue = "mock")
public class MockWhatsAppProvider implements WhatsAppProvider {
    private record Message(String code, Instant expiry) {
        @Override public String toString() { return "Message[redacted]"; }
    }

    private final Map<UUID, Message> messages = new ConcurrentHashMap<>();

    @Override
    public void sendInvitation(ResidentInvitation invitation, String code) {
        messages.values().removeIf(message -> !message.expiry().isAfter(Instant.now()));
        messages.put(invitation.getId(), new Message(code, invitation.getExpiresAt()));
        invitation.setDeliveryStatus(DeliveryStatus.MOCKED);
        invitation.setStatus(InvitationStatus.PENDING_VERIFICATION);
    }

    public String takeCode(UUID invitationId) {
        Message message = messages.remove(invitationId);
        return message != null && message.expiry().isAfter(Instant.now()) ? message.code() : null;
    }
}
