-- Preserve assessed amounts and account for later receipts separately from rent.
ALTER TABLE bookings ADD COLUMN joining_method VARCHAR(30);
ALTER TABLE bookings ADD COLUMN settlement_credit_reference VARCHAR(120);
ALTER TABLE bookings ADD COLUMN settlement_credit_method VARCHAR(30);
ALTER TABLE bookings ADD CONSTRAINT ck_settlement_credit CHECK (
    (settlement_credit_reference IS NULL AND settlement_credit_method IS NULL) OR
    (settlement_credit_reference IS NOT NULL AND settlement_credit_method IS NOT NULL
     AND settlement_recorded AND additional_due_paise > 0 AND refund_paise = 0)
);
CREATE UNIQUE INDEX ux_booking_settlement_credit ON bookings(owner_id, settlement_credit_reference);
