package com.pgmanagement.saas.modules.resident.whatsapp;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.resident.entity.DeliveryStatus;
import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.entity.ResidentInvitation;
import com.pgmanagement.saas.modules.resident.repository.ResidentInvitationRepository;
import com.pgmanagement.saas.shared.exception.ForbiddenException;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class WhatsAppDeliveryTest {
    private final ResidentInvitationRepository repo = mock(ResidentInvitationRepository.class);
    private final ResidentInvitation invitation = ResidentInvitation.builder()
            .id(UUID.randomUUID()).ownerId(UUID.randomUUID()).phone("+919800001234")
            .status(InvitationStatus.CREATED).expiresAt(Instant.now().plusSeconds(180)).build();

    // No outbound requests. The fake transport records counts without serializing the secret request body.
    private class OfflineProvider extends MetaWhatsAppProvider {
        private int requests;
        private boolean uncertain;

        OfflineProvider() {
            super(mock(ApplicationEventPublisher.class), repo, new ObjectMapper());
            ReflectionTestUtils.setField(this, "version", "v1.0");
            ReflectionTestUtils.setField(this, "phoneId", "123");
            for (String key : new String[]{"accessToken", "appLink", "language", "template"}) {
                ReflectionTestUtils.setField(this, key, UUID.randomUUID().toString());
            }
        }

        @Override
        HttpResponse<byte[]> post(HttpRequest request) {
            requests++;
            @SuppressWarnings("unchecked")
            HttpResponse<byte[]> response = mock(HttpResponse.class);
            when(response.statusCode()).thenReturn(uncertain ? 503 : requests < 3 ? 429 : 200);
            when(response.body()).thenReturn("{\"messages\":[{\"id\":\"wamid.test\"}]}".getBytes(StandardCharsets.UTF_8));
            return response;
        }
    }

    @Test
    void retriesExplicitThrottlingAndIgnoresRepeatDispatchWithoutClaimingDelivery() {
        OfflineProvider provider = new OfflineProvider();
        when(repo.findByIdAndOwnerId(invitation.getId(), invitation.getOwnerId())).thenReturn(Optional.of(invitation));
        var event = new MetaWhatsAppProvider.Dispatch(invitation.getId(), invitation.getOwnerId(), UUID.randomUUID().toString());
        provider.deliver(event);
        provider.deliver(event);
        assertThat(provider.requests).isEqualTo(3);
        assertThat(invitation.getDeliveryStatus()).isEqualTo(DeliveryStatus.SUBMITTED);
        assertThat(invitation.getProviderMessageId()).isEqualTo("wamid.test");
    }

    @Test
    void uncertainResultsAreNotResentAutomatically() {
        OfflineProvider provider = new OfflineProvider();
        provider.uncertain = true;
        when(repo.findByIdAndOwnerId(invitation.getId(), invitation.getOwnerId())).thenReturn(Optional.of(invitation));
        provider.deliver(new MetaWhatsAppProvider.Dispatch(invitation.getId(), invitation.getOwnerId(), UUID.randomUUID().toString()));
        assertThat(provider.requests).isEqualTo(1);
        assertThat(invitation.getDeliveryStatus()).isEqualTo(DeliveryStatus.UNKNOWN);
    }

    @Test
    void verifiesChallengeAndSignatureAndIgnoresDuplicatesAndLateEvents() throws Exception {
        WhatsAppWebhookController hook = new WhatsAppWebhookController(new ObjectMapper(), repo);
        String secret = UUID.randomUUID().toString();
        String verify = UUID.randomUUID().toString();
        ReflectionTestUtils.setField(hook, "secret", secret);
        ReflectionTestUtils.setField(hook, "verifyToken", verify);
        ReflectionTestUtils.setField(hook, "phoneId", "123");
        ReflectionTestUtils.setField(hook, "accountId", "321");
        assertThatThrownBy(() -> hook.subscribe("subscribe", "", "challenge")).isInstanceOf(ForbiddenException.class);
        assertThat(hook.subscribe("subscribe", verify, "challenge")).isEqualTo("challenge");
        invitation.setDeliveryStatus(DeliveryStatus.SUBMITTED);
        invitation.setStatus(InvitationStatus.ACCEPTED);
        when(repo.findByProviderMessageId("wamid.test")).thenReturn(Optional.of(invitation));
        byte[] delivered = payload("delivered");
        assertThatThrownBy(() -> hook.receive("sha256=fake", delivered)).isInstanceOf(ForbiddenException.class);
        assertThat(invitation.getDeliveryStatus()).isEqualTo(DeliveryStatus.SUBMITTED);
        for (String state : new String[]{"delivered", "delivered", "sent", "failed"}) {
            byte[] body = payload(state);
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            hook.receive("sha256=" + HexFormat.of().formatHex(mac.doFinal(body)), body);
            assertThat(invitation.getDeliveryStatus()).isEqualTo(DeliveryStatus.DELIVERED);
            assertThat(invitation.getStatus()).isEqualTo(InvitationStatus.ACCEPTED);
        }
    }

    private byte[] payload(String state) {
        return """
                {"object":"whatsapp_business_account","entry":[{"id":"321","changes":[{"field":"messages","value":{
                "metadata":{"phone_number_id":"123"},"statuses":[{"id":"wamid.test","status":"%s"}]}}]}]}
                """.formatted(state).getBytes(StandardCharsets.UTF_8);
    }
}
