package com.pgmanagement.saas.modules.resident.whatsapp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.resident.entity.DeliveryStatus;
import com.pgmanagement.saas.modules.resident.entity.InvitationStatus;
import com.pgmanagement.saas.modules.resident.repository.ResidentInvitationRepository;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ForbiddenException;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;

@RestController
@RequestMapping("/webhooks/whatsapp")
@Profile("(prod | production) & !dev & !test")
@ConditionalOnProperty(name = "app.whatsapp.provider", havingValue = "meta")
@RequiredArgsConstructor
public class WhatsAppWebhookController {
    private final ObjectMapper mapper;
    private final ResidentInvitationRepository invitations;

    @Value("${WHATSAPP_APP_SECRET:}") private String secret;
    @Value("${WHATSAPP_WEBHOOK_VERIFY_TOKEN:}") private String verifyToken;
    @Value("${WHATSAPP_PHONE_NUMBER_ID:}") private String phoneId;
    @Value("${WHATSAPP_BUSINESS_ACCOUNT_ID:}") private String accountId;

    @GetMapping(produces = "text/plain")
    public String subscribe(@RequestParam("hub.mode") String mode,
                            @RequestParam("hub.verify_token") String token,
                            @RequestParam("hub.challenge") String challenge) {
        if (!"subscribe".equals(mode) || verifyToken.isBlank() || !equal(verifyToken, token)) {
            throw new ForbiddenException("Invalid webhook challenge");
        }
        return challenge;
    }

    @PostMapping
    @Transactional
    public ResponseEntity<Void> receive(@RequestHeader(value = "X-Hub-Signature-256", defaultValue = "") String signature,
                                        @RequestBody byte[] body) throws GeneralSecurityException {
        if (signature.isBlank() || secret.isBlank() || phoneId.isBlank() || accountId.isBlank()) {
            throw new ForbiddenException("Webhook authentication required");
        }
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        if (!equal("sha256=" + HexFormat.of().formatHex(mac.doFinal(body)), signature)) {
            throw new ForbiddenException("Invalid webhook signature");
        }

        JsonNode payload;
        try {
            payload = mapper.readTree(body);
        } catch (IOException ex) {
            throw new BadRequestException("Invalid webhook body");
        }
        if (!"whatsapp_business_account".equals(payload.path("object").asText())) {
            throw new BadRequestException("Invalid webhook object");
        }
        for (JsonNode entry : payload.path("entry")) {
            if (!accountId.equals(entry.path("id").asText())) continue;
            for (JsonNode change : entry.path("changes")) {
                JsonNode value = change.path("value");
                if (!"messages".equals(change.path("field").asText())
                        || !phoneId.equals(value.path("metadata").path("phone_number_id").asText())) continue;
                for (JsonNode event : value.path("statuses")) {
                    recordStatus(event);
                }
            }
        }
        return ResponseEntity.ok().build();
    }

    private void recordStatus(JsonNode event) {
        String id = event.path("id").asText("");
        if (id.isBlank()) return;
        DeliveryStatus next;
        try {
            next = DeliveryStatus.valueOf(event.path("status").asText("").toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            return;
        }
        invitations.findByProviderMessageId(id).ifPresent(invitation -> {
            if (!invitation.getDeliveryStatus().canAdvanceTo(next)) return;
            invitation.setDeliveryStatus(next);
            InvitationStatus status = invitation.getStatus();
            if (status == InvitationStatus.PENDING_VERIFICATION || status == InvitationStatus.SENT) {
                if (next == DeliveryStatus.FAILED) {
                    invitation.setStatus(InvitationStatus.FAILED);
                } else if (next == DeliveryStatus.SENT) {
                    invitation.setStatus(InvitationStatus.SENT);
                } else {
                    invitation.setStatus(InvitationStatus.PENDING_VERIFICATION);
                }
            }
        });
    }

    private boolean equal(String a, String b) {
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }
}
