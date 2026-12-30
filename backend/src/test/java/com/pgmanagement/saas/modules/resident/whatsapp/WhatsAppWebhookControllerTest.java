package com.pgmanagement.saas.modules.resident.whatsapp;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.resident.entity.DeliveryStatus;
import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.entity.ResidentInvitation;
import com.pgmanagement.saas.modules.resident.repository.ResidentInvitationRepository;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ForbiddenException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.EnumSet;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class WhatsAppWebhookControllerTest {
    private static final String APP_SECRET = "test-whatsapp-app-secret";
    private static final String VERIFY_TOKEN = "test-verify-token";
    private static final String PHONE_ID = "1234567890";
    private static final String ACCOUNT_ID = "9876543210";
    private static final String MESSAGE_ID = "wamid.webhook.test";

    private ResidentInvitationRepository invitations;
    private WhatsAppWebhookController controller;

    @BeforeEach
    void setUp() {
        invitations = mock(ResidentInvitationRepository.class);
        controller = new WhatsAppWebhookController(new ObjectMapper(), invitations);
        ReflectionTestUtils.setField(controller, "secret", APP_SECRET);
        ReflectionTestUtils.setField(controller, "verifyToken", VERIFY_TOKEN);
        ReflectionTestUtils.setField(controller, "phoneId", PHONE_ID);
        ReflectionTestUtils.setField(controller, "accountId", ACCOUNT_ID);
    }

    @Test
    void subscribeReturnsChallengeOnlyForValidModeAndMatchingNonBlankToken() {
        assertThat(controller.subscribe("subscribe", VERIFY_TOKEN, "challenge-123"))
                .isEqualTo("challenge-123");

        assertThatThrownBy(() -> controller.subscribe("unsubscribe", VERIFY_TOKEN, "challenge-123"))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> controller.subscribe("subscribe", "wrong-token", "challenge-123"))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> controller.subscribe("subscribe", "   ", "challenge-123"))
                .isInstanceOf(ForbiddenException.class);

        ReflectionTestUtils.setField(controller, "verifyToken", "");
        assertThatThrownBy(() -> controller.subscribe("subscribe", VERIFY_TOKEN, "challenge-123"))
                .isInstanceOf(ForbiddenException.class);
    }

    @Test
    void receiveVerifiesConstantTimeHmacSha256SignatureAndRequiredConfig() throws Exception {
        byte[] body = statusPayload(ACCOUNT_ID, "messages", PHONE_ID, MESSAGE_ID, "sent");
        String validSig = sign(body, APP_SECRET);

        ResponseEntity<Void> ok = controller.receive(validSig, body);
        assertThat(ok.getStatusCode()).isEqualTo(HttpStatus.OK);

        // Missing or blank signature header
        assertThatThrownBy(() -> controller.receive("", body))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> controller.receive("   ", body))
                .isInstanceOf(ForbiddenException.class);

        // Tampered payload, wrong prefix, raw hex, and uppercase hex mismatch
        byte[] tampered = statusPayload(ACCOUNT_ID, "messages", PHONE_ID, MESSAGE_ID, "failed");
        String rawHex = validSig.substring("sha256=".length());
        assertThatThrownBy(() -> controller.receive(validSig, tampered))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> controller.receive("sha1=" + rawHex, body))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> controller.receive(rawHex, body))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> controller.receive("sha256=" + rawHex.toUpperCase(Locale.ROOT), body))
                .isInstanceOf(ForbiddenException.class);

        // Missing required webhook configuration values
        ReflectionTestUtils.setField(controller, "secret", "");
        assertThatThrownBy(() -> controller.receive(validSig, body))
                .isInstanceOf(ForbiddenException.class);
        ReflectionTestUtils.setField(controller, "secret", APP_SECRET);

        ReflectionTestUtils.setField(controller, "phoneId", "");
        assertThatThrownBy(() -> controller.receive(validSig, body))
                .isInstanceOf(ForbiddenException.class);
        ReflectionTestUtils.setField(controller, "phoneId", PHONE_ID);

        ReflectionTestUtils.setField(controller, "accountId", "");
        assertThatThrownBy(() -> controller.receive(validSig, body))
                .isInstanceOf(ForbiddenException.class);
    }

    @Test
    void receiveRejectsMalformedJsonAndWrongObjectType() throws Exception {
        byte[] malformed = "{not-valid-json".getBytes(StandardCharsets.UTF_8);
        assertThatThrownBy(() -> controller.receive(sign(malformed, APP_SECRET), malformed))
                .isInstanceOf(BadRequestException.class);

        byte[] wrongObject = "{\"object\":\"instagram\",\"entry\":[]}".getBytes(StandardCharsets.UTF_8);
        assertThatThrownBy(() -> controller.receive(sign(wrongObject, APP_SECRET), wrongObject))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void receiveIgnoresMismatchedAccountFieldPhoneBlankIdAndUnknownStatus() throws Exception {
        byte[] wrongAccount = statusPayload("other-account", "messages", PHONE_ID, MESSAGE_ID, "sent");
        byte[] wrongField = statusPayload(ACCOUNT_ID, "statuses", PHONE_ID, MESSAGE_ID, "sent");
        byte[] wrongPhone = statusPayload(ACCOUNT_ID, "messages", "other-phone", MESSAGE_ID, "sent");
        byte[] blankId = statusPayload(ACCOUNT_ID, "messages", PHONE_ID, "   ", "sent");
        byte[] unknownStatus = statusPayload(ACCOUNT_ID, "messages", PHONE_ID, MESSAGE_ID, "queued_unknown");

        for (byte[] payload : new byte[][]{wrongAccount, wrongField, wrongPhone, blankId, unknownStatus}) {
            ResponseEntity<Void> response = controller.receive(sign(payload, APP_SECRET), payload);
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        }
        verify(invitations, never()).findByProviderMessageId(anyString());
        verifyNoInteractions(invitations);
    }

    @Test
    void deliveryStatusCanAdvanceToEnforcesMonotonicStateMatrix() {
        assertAllowedTransitions(DeliveryStatus.SUBMITTED,
                EnumSet.of(DeliveryStatus.SENT, DeliveryStatus.DELIVERED, DeliveryStatus.READ, DeliveryStatus.FAILED));
        assertAllowedTransitions(DeliveryStatus.SENT,
                EnumSet.of(DeliveryStatus.DELIVERED, DeliveryStatus.READ, DeliveryStatus.FAILED));
        assertAllowedTransitions(DeliveryStatus.DELIVERED,
                EnumSet.of(DeliveryStatus.READ));

        for (DeliveryStatus terminal : new DeliveryStatus[]{
                DeliveryStatus.PENDING,
                DeliveryStatus.MOCKED,
                DeliveryStatus.READ,
                DeliveryStatus.FAILED,
                DeliveryStatus.UNKNOWN}) {
            assertAllowedTransitions(terminal, EnumSet.noneOf(DeliveryStatus.class));
        }
    }

    @Test
    void receiveUpdatesDeliveryAndInvitationStatusesAccordingToExistingRules() throws Exception {
        // SUBMITTED + PENDING_VERIFICATION -> SENT -> DELIVERED -> READ
        ResidentInvitation flow = newInvitation(DeliveryStatus.SUBMITTED, InvitationStatus.PENDING_VERIFICATION);
        when(invitations.findByProviderMessageId(MESSAGE_ID)).thenReturn(Optional.of(flow));

        byte[] sent = statusPayload(ACCOUNT_ID, "messages", PHONE_ID, MESSAGE_ID, "sent");
        assertThat(controller.receive(sign(sent, APP_SECRET), sent).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(flow.getDeliveryStatus()).isEqualTo(DeliveryStatus.SENT);
        assertThat(flow.getStatus()).isEqualTo(InvitationStatus.SENT);

        // Matches existing WhatsAppWebhookController behavior (lines 107-113): non-SENT/non-FAILED sets PENDING_VERIFICATION
        byte[] delivered = statusPayload(ACCOUNT_ID, "messages", PHONE_ID, MESSAGE_ID, "delivered");
        assertThat(controller.receive(sign(delivered, APP_SECRET), delivered).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(flow.getDeliveryStatus()).isEqualTo(DeliveryStatus.DELIVERED);
        assertThat(flow.getStatus()).isEqualTo(InvitationStatus.PENDING_VERIFICATION);

        // Regressions and duplicates from DELIVERED are ignored
        for (String ignored : new String[]{"sent", "failed", "delivered"}) {
            byte[] payload = statusPayload(ACCOUNT_ID, "messages", PHONE_ID, MESSAGE_ID, ignored);
            assertThat(controller.receive(sign(payload, APP_SECRET), payload).getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(flow.getDeliveryStatus()).isEqualTo(DeliveryStatus.DELIVERED);
        }

        // DELIVERED -> READ allowed
        byte[] read = statusPayload(ACCOUNT_ID, "messages", PHONE_ID, MESSAGE_ID, "read");
        assertThat(controller.receive(sign(read, APP_SECRET), read).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(flow.getDeliveryStatus()).isEqualTo(DeliveryStatus.READ);
        assertThat(flow.getStatus()).isEqualTo(InvitationStatus.PENDING_VERIFICATION);

        // SUBMITTED + PENDING_VERIFICATION -> FAILED marks invitation FAILED
        ResidentInvitation failedFlow = newInvitation(DeliveryStatus.SUBMITTED, InvitationStatus.PENDING_VERIFICATION);
        when(invitations.findByProviderMessageId(MESSAGE_ID)).thenReturn(Optional.of(failedFlow));
        byte[] failed = statusPayload(ACCOUNT_ID, "messages", PHONE_ID, MESSAGE_ID, "failed");
        assertThat(controller.receive(sign(failed, APP_SECRET), failed).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(failedFlow.getDeliveryStatus()).isEqualTo(DeliveryStatus.FAILED);
        assertThat(failedFlow.getStatus()).isEqualTo(InvitationStatus.FAILED);

        // ACCEPTED invitation preserves ACCEPTED status even when delivery advances
        ResidentInvitation accepted = newInvitation(DeliveryStatus.SUBMITTED, InvitationStatus.ACCEPTED);
        when(invitations.findByProviderMessageId(MESSAGE_ID)).thenReturn(Optional.of(accepted));
        assertThat(controller.receive(sign(delivered, APP_SECRET), delivered).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(accepted.getDeliveryStatus()).isEqualTo(DeliveryStatus.DELIVERED);
        assertThat(accepted.getStatus()).isEqualTo(InvitationStatus.ACCEPTED);
    }

    private static void assertAllowedTransitions(DeliveryStatus from, Set<DeliveryStatus> allowed) {
        for (DeliveryStatus to : DeliveryStatus.values()) {
            assertThat(from.canAdvanceTo(to))
                    .as("%s -> %s", from, to)
                    .isEqualTo(allowed.contains(to));
        }
    }

    private static ResidentInvitation newInvitation(DeliveryStatus deliveryStatus, InvitationStatus status) {
        return ResidentInvitation.builder()
                .id(UUID.randomUUID())
                .ownerId(UUID.randomUUID())
                .phone("+919800001234")
                .providerMessageId(MESSAGE_ID)
                .deliveryStatus(deliveryStatus)
                .status(status)
                .expiresAt(Instant.now().plusSeconds(300))
                .build();
    }

    private static String sign(byte[] body, String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return "sha256=" + HexFormat.of().formatHex(mac.doFinal(body));
    }

    private static byte[] statusPayload(
            String entryId,
            String field,
            String metadataPhoneId,
            String messageId,
            String status) {
        return """
                {"object":"whatsapp_business_account","entry":[{"id":"%s","changes":[{"field":"%s","value":{
                "metadata":{"phone_number_id":"%s"},"statuses":[{"id":"%s","status":"%s"}]}}]}]}
                """.formatted(entryId, field, metadataPhoneId, messageId, status).getBytes(StandardCharsets.UTF_8);
    }
}
