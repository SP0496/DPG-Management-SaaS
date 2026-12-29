package com.pgmanagement.saas.modules.resident.whatsapp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.resident.entity.DeliveryStatus;
import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.entity.ResidentInvitation;
import com.pgmanagement.saas.modules.resident.repository.ResidentInvitationRepository;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionalEventListener;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Component
@Profile("(prod | production) & !dev & !test")
@ConditionalOnProperty(name = "app.whatsapp.provider", havingValue = "meta")
@RequiredArgsConstructor
@Slf4j
public class MetaWhatsAppProvider implements WhatsAppProvider {
    private final ApplicationEventPublisher events;
    private final ResidentInvitationRepository invitations;
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();

    @Value("${WHATSAPP_GRAPH_VERSION:}") private String version;
    @Value("${WHATSAPP_ACCESS_TOKEN:}") private String accessToken;
    @Value("${WHATSAPP_PHONE_NUMBER_ID:}") private String phoneId;
    @Value("${WHATSAPP_BUSINESS_ACCOUNT_ID:}") private String accountId;
    @Value("${WHATSAPP_APP_SECRET:}") private String secret;
    @Value("${WHATSAPP_WEBHOOK_VERIFY_TOKEN:}") private String verifyToken;
    @Value("${WHATSAPP_INVITATION_TEMPLATE:}") private String template;
    @Value("${WHATSAPP_TEMPLATE_LANGUAGE:en_US}") private String language;
    @Value("${APP_DOWNLOAD_URL:}") private String appLink;

    record Dispatch(UUID id, UUID ownerId, String code) {
        @Override public String toString() { return "Dispatch[redacted]"; }
    }

    @Override
    public void sendInvitation(ResidentInvitation invitation, String code) {
        if (!version.matches("v[0-9]+\\.[0-9]+") || !phoneId.matches("[0-9]+") || !accountId.matches("[0-9]+")
                || List.of(accessToken, secret, verifyToken, template, language).stream().anyMatch(String::isBlank)
                || !appLink.startsWith("https://")) {
            throw new ServiceUnavailableException("WhatsApp template delivery is not configured");
        }
        events.publishEvent(new Dispatch(invitation.getId(), invitation.getOwnerId(), code));
    }

    // Never send a code from a rolled-back invitation. Serialize dispatch with cancellation and resend.
    @TransactionalEventListener
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void deliver(Dispatch event) {
        ResidentInvitation invitation = invitations.findByIdAndOwnerId(event.id(), event.ownerId()).orElse(null);
        if (invitation == null || !invitation.getStatus().isOpen()
                || invitation.getDeliveryStatus() != DeliveryStatus.PENDING
                || !invitation.getExpiresAt().isAfter(Instant.now())) {
            return;
        }

        DeliveryStatus result;
        try {
            result = dispatch(invitation, event.code());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            result = DeliveryStatus.UNKNOWN;
        } catch (IOException | RuntimeException ex) {
            result = DeliveryStatus.UNKNOWN;
        }
        invitation.setDeliveryStatus(result);
        if (result == DeliveryStatus.FAILED) {
            invitation.setStatus(InvitationStatus.FAILED);
        } else if (invitation.getStatus() == InvitationStatus.CREATED) {
            invitation.setStatus(InvitationStatus.PENDING_VERIFICATION);
        }
        if (result != DeliveryStatus.SUBMITTED) {
            log.warn("WhatsApp invitation {} dispatch result {}", invitation.getId(), result);
        }
    }

    private DeliveryStatus dispatch(ResidentInvitation invitation, String code) throws IOException, InterruptedException {
        String expiry = DateTimeFormatter.ofPattern("dd MMM uuuu, HH:mm 'IST'", Locale.ENGLISH)
                .withZone(ZoneId.of("Asia/Kolkata")).format(invitation.getExpiresAt());
        List<Map<String, String>> parameters = List.of(appLink, code, expiry).stream()
                .map(text -> Map.of("type", "text", "text", text)).toList();
        byte[] body = mapper.writeValueAsBytes(Map.of(
                "messaging_product", "whatsapp",
                "to", invitation.getPhone().substring(1),
                "type", "template",
                "template", Map.of("name", template, "language", Map.of("code", language),
                        "components", List.of(Map.of("type", "body", "parameters", parameters)))));
        HttpRequest request = HttpRequest.newBuilder(URI.create("https://graph.facebook.com/" + version + "/" + phoneId + "/messages"))
                .header("Authorization", "Bearer " + accessToken)
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(5))
                .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();

        // Only explicit throttling is safe to retry. A timeout or 5xx may already have sent a message.
        for (int attempt = 0; attempt < 3; attempt++) {
            HttpResponse<byte[]> response = post(request);
            int status = response.statusCode();
            if (status == 429 && attempt < 2) {
                Thread.sleep(250L << attempt);
                continue;
            }
            if (status >= 400 && status < 500 && status != 408) {
                return DeliveryStatus.FAILED;
            }
            if (status < 200 || status >= 300) {
                return DeliveryStatus.UNKNOWN;
            }
            JsonNode message = mapper.readTree(response.body()).path("messages").path(0);
            String id = message.path("id").asText("");
            if (!id.startsWith("wamid.") || id.length() > 255) {
                return DeliveryStatus.UNKNOWN;
            }
            invitation.setProviderMessageId(id);
            return DeliveryStatus.SUBMITTED;
        }
        return DeliveryStatus.FAILED;
    }

    HttpResponse<byte[]> post(HttpRequest request) throws IOException, InterruptedException {
        return http.send(request, HttpResponse.BodyHandlers.ofByteArray());
    }
}
