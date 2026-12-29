package com.pgmanagement.saas.modules.resident.whatsapp;

import com.pgmanagement.saas.modules.resident.repository.ResidentInvitationRepository;
import com.pgmanagement.saas.shared.exception.ForbiddenException;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import com.pgmanagement.saas.shared.security.TenantContext;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
@Profile("(dev | test) & !prod & !production")
@ConditionalOnProperty(name = "app.whatsapp.provider", havingValue = "mock")
public class DevInvitationController {
    private final MockWhatsAppProvider mock;
    private final ResidentInvitationRepository invitations;

    @Value("${app.sms.dev-otp-retrieval.enabled:false}")
    private boolean devRetrievalEnabled;

    @PostMapping("/dev/invitations/{id}/read")
    @PreAuthorize("hasRole('OWNER')")
    @Transactional
    public ResponseEntity<String> read(@PathVariable UUID id, HttpServletRequest request) throws UnknownHostException {
        if (!devRetrievalEnabled || request.getRemoteAddr() == null
                || !InetAddress.getByName(request.getRemoteAddr()).isLoopbackAddress()) {
            throw new ForbiddenException("Mock invitation retrieval unavailable");
        }
        var invitation = invitations.findByIdAndOwnerId(id, TenantContext.currentUserId())
                .filter(i -> i.getStatus().isOpen())
                .orElseThrow(() -> new ResourceNotFoundException("No pending invitation"));
        String code = mock.takeCode(invitation.getId());
        if (code == null) {
            throw new ResourceNotFoundException("No mock message available");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(code);
    }
}
