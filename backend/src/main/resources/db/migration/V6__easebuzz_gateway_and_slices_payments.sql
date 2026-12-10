-- Easebuzz payment gateway orders, Slices multi-owner split mapping, signed webhook deduplication, and refund tracking

-- 1. Extend owner_profiles with Easebuzz / Slices merchant onboarding & split metadata
ALTER TABLE owner_profiles ADD COLUMN gateway_provider VARCHAR(30);
ALTER TABLE owner_profiles ADD COLUMN gateway_sub_merchant_id VARCHAR(120);
ALTER TABLE owner_profiles ADD COLUMN gateway_split_label VARCHAR(120);
ALTER TABLE owner_profiles ADD COLUMN gateway_kyc_status VARCHAR(40) NOT NULL DEFAULT 'NOT_STARTED';
ALTER TABLE owner_profiles ADD COLUMN gateway_slices_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE owner_profiles ADD COLUMN gateway_onboarding_notes TEXT;

-- 2. Extend payments & payment_audit_logs to link gateway orders cleanly
ALTER TABLE payments ADD COLUMN gateway_order_id UUID;
ALTER TABLE payments ADD COLUMN gateway_provider VARCHAR(30);
ALTER TABLE payments ADD COLUMN settlement_status VARCHAR(30);

ALTER TABLE payment_audit_logs ADD COLUMN payment_order_id UUID;

-- 3. Authoritative gateway payment orders & transaction tracking
CREATE TABLE payment_orders (
    id                    UUID PRIMARY KEY,
    owner_id              UUID                     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    property_id           UUID                     NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    booking_id            UUID                     NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    resident_id           UUID                     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invoice_id            UUID                     NOT NULL REFERENCES rent_invoices(id) ON DELETE CASCADE,
    payment_id            UUID                     REFERENCES payments(id) ON DELETE SET NULL,
    idempotency_key       VARCHAR(120)             NOT NULL UNIQUE,
    merchant_txn_id       VARCHAR(80)              NOT NULL UNIQUE,
    provider              VARCHAR(30)              NOT NULL,
    provider_access_key   VARCHAR(255),
    provider_payment_id   VARCHAR(120),
    bank_ref_num          VARCHAR(120),
    selected_method       VARCHAR(30)              NOT NULL,
    provider_mode         VARCHAR(30),
    upi_app               VARCHAR(40),
    amount_paise          BIGINT                   NOT NULL,
    currency              VARCHAR(10)              NOT NULL DEFAULT 'INR',
    status                VARCHAR(30)              NOT NULL,
    settlement_status     VARCHAR(30)              NOT NULL DEFAULT 'PENDING',
    settlement_reference  VARCHAR(120),
    settled_at            TIMESTAMP WITH TIME ZONE,
    split_label           VARCHAR(120),
    sub_merchant_id       VARCHAR(120),
    split_payload         TEXT,
    refunded_amount_paise BIGINT                   NOT NULL DEFAULT 0,
    failure_reason        TEXT,
    receipt_number        VARCHAR(60)              UNIQUE,
    checkout_url          TEXT,
    upi_intent_url        TEXT,
    paid_at               TIMESTAMP WITH TIME ZONE,
    expires_at            TIMESTAMP WITH TIME ZONE,
    created_at            TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at            TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_pay_orders_owner_status ON payment_orders(owner_id, status);
CREATE INDEX idx_pay_orders_resident ON payment_orders(resident_id, created_at);
CREATE INDEX idx_pay_orders_invoice ON payment_orders(invoice_id);
CREATE INDEX idx_pay_orders_provider_pay_id ON payment_orders(provider_payment_id);

-- 4. Signed webhook idempotency & audit log
CREATE TABLE payment_webhook_events (
    id                  UUID PRIMARY KEY,
    provider            VARCHAR(30)              NOT NULL,
    event_key           VARCHAR(160)             NOT NULL UNIQUE,
    event_type          VARCHAR(60)              NOT NULL,
    merchant_txn_id     VARCHAR(80),
    provider_payment_id VARCHAR(120),
    signature_valid     BOOLEAN                  NOT NULL,
    processing_status   VARCHAR(30)              NOT NULL,
    payload             TEXT                     NOT NULL,
    error_message       TEXT,
    received_at         TIMESTAMP WITH TIME ZONE NOT NULL,
    processed_at        TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_pay_webhooks_txn ON payment_webhook_events(merchant_txn_id);

-- 5. Gateway refund tracking
CREATE TABLE payment_refunds (
    id                   UUID PRIMARY KEY,
    payment_order_id     UUID                     NOT NULL REFERENCES payment_orders(id) ON DELETE CASCADE,
    payment_id           UUID                     REFERENCES payments(id) ON DELETE SET NULL,
    owner_id             UUID                     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resident_id          UUID                     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invoice_id           UUID                     NOT NULL REFERENCES rent_invoices(id) ON DELETE CASCADE,
    merchant_refund_id   VARCHAR(80)              NOT NULL UNIQUE,
    provider_refund_id   VARCHAR(120),
    amount_paise         BIGINT                   NOT NULL,
    currency             VARCHAR(10)              NOT NULL DEFAULT 'INR',
    reason               TEXT,
    status               VARCHAR(30)              NOT NULL,
    initiated_by_user_id UUID                     NOT NULL,
    provider_response    TEXT,
    refunded_at          TIMESTAMP WITH TIME ZONE,
    created_at           TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at           TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_pay_refunds_order ON payment_refunds(payment_order_id);
CREATE INDEX idx_pay_refunds_owner ON payment_refunds(owner_id);
