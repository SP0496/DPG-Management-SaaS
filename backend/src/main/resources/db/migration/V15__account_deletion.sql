-- ==============================================================================
-- V15: Google Play-compliant Account Deletion & Immutable Audit Log
-- Compatible with PostgreSQL 16 and H2 MODE=PostgreSQL.
-- ==============================================================================

ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN deletion_reason VARCHAR(250);

CREATE TABLE account_deletion_audit_logs (
    id              UUID PRIMARY KEY,
    user_id         UUID         NOT NULL REFERENCES users(id),
    role            VARCHAR(30)  NOT NULL,
    deletion_reason VARCHAR(250),
    deleted_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_account_deletion_audit_user ON account_deletion_audit_logs(user_id);
