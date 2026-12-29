package com.pgmanagement.saas.modules.resident.entity;

public enum DeliveryStatus {
    PENDING, MOCKED, SUBMITTED, SENT, DELIVERED, READ, FAILED, UNKNOWN;

    public boolean canAdvanceTo(DeliveryStatus next) {
        return switch (this) {
            case SUBMITTED -> next == SENT || next == DELIVERED || next == READ || next == FAILED;
            case SENT -> next == DELIVERED || next == READ || next == FAILED;
            case DELIVERED -> next == READ;
            default -> false;
        };
    }
}
