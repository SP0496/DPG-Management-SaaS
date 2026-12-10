ALTER TABLE payment_orders ADD COLUMN provider_closed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE payment_refunds ADD COLUMN ledger_applied BOOLEAN NOT NULL DEFAULT FALSE;

-- The old refund flow posted all accepted refunds, including PROCESSING.
UPDATE payment_refunds SET ledger_applied = TRUE WHERE status IN ('PROCESSING', 'SUCCESS');
