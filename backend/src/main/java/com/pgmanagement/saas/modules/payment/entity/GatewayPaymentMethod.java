package com.pgmanagement.saas.modules.payment.entity;

public enum GatewayPaymentMethod {
    UPI,
    DEBIT_CARD,
    CREDIT_CARD,
    NET_BANKING;

    public String toEasebuzzPaymentMode() {
        return switch (this) {
            case UPI -> "UPI";
            case DEBIT_CARD -> "DC";
            case CREDIT_CARD -> "CC";
            case NET_BANKING -> "NB";
        };
    }

    public PaymentMethod toLedgerPaymentMethod() {
        return switch (this) {
            case UPI -> PaymentMethod.UPI_GATEWAY;
            case DEBIT_CARD -> PaymentMethod.DEBIT_CARD;
            case CREDIT_CARD -> PaymentMethod.CREDIT_CARD;
            case NET_BANKING -> PaymentMethod.NET_BANKING;
        };
    }
}
