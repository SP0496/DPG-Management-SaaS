package com.pgmanagement.saas.modules.resident.entity;

public enum InvitationStatus {
    PENDING, // Legacy invitations issued before V10
    CREATED,
    SENT,
    PENDING_VERIFICATION,
    VERIFIED,
    CANCELLED,
    FAILED,
    ACCEPTED,
    REVOKED,
    EXPIRED;

    public boolean isOpen() {
        return switch (this) {
            case PENDING, CREATED, SENT, PENDING_VERIFICATION, VERIFIED -> true;
            default -> false;
        };
    }
}
