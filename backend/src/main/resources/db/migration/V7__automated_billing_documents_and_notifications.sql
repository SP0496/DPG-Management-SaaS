-- Automated rent billing, proration, late-fee guards, private PDF document registry, and deduplicated notifications

-- 1. Rent invoice automation & tax/discount/proration columns
ALTER TABLE rent_invoices ADD COLUMN active_billing_key VARCHAR(120);
ALTER TABLE rent_invoices ADD COLUMN prorated BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE rent_invoices ADD COLUMN occupied_days INTEGER;
ALTER TABLE rent_invoices ADD COLUMN total_month_days INTEGER;
ALTER TABLE rent_invoices ADD COLUMN tax_amount_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE rent_invoices ADD COLUMN discount_amount_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE rent_invoices ADD COLUMN late_fee_applied_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE rent_invoices ADD COLUMN paid_invoice_issued_at TIMESTAMP WITH TIME ZONE;

UPDATE rent_invoices
SET active_billing_key = CAST(booking_id AS VARCHAR(36)) || ':' || SUBSTRING(CAST(billing_month AS VARCHAR(20)), 1, 7)
WHERE status <> 'CANCELLED';

ALTER TABLE rent_invoices
    ADD CONSTRAINT uk_rent_invoices_active_billing_key UNIQUE (active_billing_key);

-- 2. Explicit opt-in GST (0% by default) and auto late-fee toggle per PG property
ALTER TABLE properties ADD COLUMN gst_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE properties ADD COLUMN gst_rate_bps INTEGER NOT NULL DEFAULT 0;
ALTER TABLE properties ADD COLUMN auto_late_fee_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- 3. Persistent private PDF document registry (post-payment only for INVOICE_PDF and RECEIPT_PDF)
CREATE TABLE payment_documents (
    id                UUID PRIMARY KEY,
    document_type     VARCHAR(30)              NOT NULL,
    document_number   VARCHAR(80)              NOT NULL UNIQUE,
    doc_dedupe_key    VARCHAR(140)             NOT NULL UNIQUE,
    owner_id          UUID                     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    property_id       UUID                     NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    booking_id        UUID                     NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    resident_id       UUID                     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invoice_id        UUID                     NOT NULL REFERENCES rent_invoices(id) ON DELETE CASCADE,
    payment_id        UUID                     REFERENCES payments(id) ON DELETE SET NULL,
    payment_order_id  UUID                     REFERENCES payment_orders(id) ON DELETE SET NULL,
    submission_id     UUID                     REFERENCES payment_submissions(id) ON DELETE SET NULL,
    storage_path      VARCHAR(500)             NOT NULL,
    sha256_checksum   VARCHAR(64)              NOT NULL,
    size_bytes        BIGINT                   NOT NULL,
    generated_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_pay_docs_owner ON payment_documents(owner_id, generated_at);
CREATE INDEX idx_pay_docs_resident ON payment_documents(resident_id, generated_at);
CREATE INDEX idx_pay_docs_invoice ON payment_documents(invoice_id);
CREATE INDEX idx_pay_docs_order ON payment_documents(payment_order_id);

-- 4. Automated billing & reconciliation execution audit log
CREATE TABLE billing_job_runs (
    id                     UUID PRIMARY KEY,
    job_name               VARCHAR(80)              NOT NULL,
    trigger_source         VARCHAR(40)              NOT NULL,
    billing_month          DATE,
    processed_count        INTEGER                  NOT NULL DEFAULT 0,
    created_count          INTEGER                  NOT NULL DEFAULT 0,
    skipped_count          INTEGER                  NOT NULL DEFAULT 0,
    overdue_updated_count  INTEGER                  NOT NULL DEFAULT 0,
    late_fees_applied_count INTEGER                 NOT NULL DEFAULT 0,
    status                 VARCHAR(30)              NOT NULL,
    error_message          TEXT,
    started_at             TIMESTAMP WITH TIME ZONE NOT NULL,
    completed_at           TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_billing_jobs_started ON billing_job_runs(started_at);

-- 5. Notification deduplication & per-user preferences
CREATE TABLE notification_dispatch_log (
    id                UUID PRIMARY KEY,
    dedupe_key        VARCHAR(180)             NOT NULL UNIQUE,
    recipient_id      UUID                     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    owner_id          UUID                     REFERENCES users(id) ON DELETE CASCADE,
    invoice_id        UUID                     REFERENCES rent_invoices(id) ON DELETE CASCADE,
    payment_order_id  UUID                     REFERENCES payment_orders(id) ON DELETE CASCADE,
    notification_type VARCHAR(40)              NOT NULL,
    sent_at           TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_notif_log_recipient ON notification_dispatch_log(recipient_id, sent_at);

CREATE TABLE notification_preferences (
    id                             UUID PRIMARY KEY,
    user_id                        UUID                     NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    due_reminders_enabled          BOOLEAN                  NOT NULL DEFAULT TRUE,
    overdue_reminders_enabled      BOOLEAN                  NOT NULL DEFAULT TRUE,
    payment_alerts_enabled         BOOLEAN                  NOT NULL DEFAULT TRUE,
    owner_exception_alerts_enabled BOOLEAN                  NOT NULL DEFAULT TRUE,
    overdue_repeat_days            INTEGER                  NOT NULL DEFAULT 7,
    updated_at                     TIMESTAMP WITH TIME ZONE NOT NULL
);
