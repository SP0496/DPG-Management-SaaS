package com.pgmanagement.saas.modules.resident.whatsapp;

import com.pgmanagement.saas.modules.resident.entity.ResidentInvitation;

public interface WhatsAppProvider {
    void sendInvitation(ResidentInvitation invitation, String code);
}
