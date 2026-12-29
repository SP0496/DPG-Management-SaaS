ALTER TABLE bookings ADD COLUMN include_joining_day BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE bookings ADD COLUMN refundable_deposit_paise BIGINT NOT NULL DEFAULT 0 CHECK (refundable_deposit_paise >= 0);
ALTER TABLE bookings ADD COLUMN joining_rent_paise BIGINT;
ALTER TABLE bookings ADD COLUMN original_rent_paise BIGINT;
ALTER TABLE bookings ADD COLUMN joining_reference VARCHAR(120);
ALTER TABLE bookings ADD COLUMN owner_initiated BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN notice_approved BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN settlement_recorded BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN refund_paise BIGINT NOT NULL DEFAULT 0 CHECK (refund_paise >= 0);
ALTER TABLE bookings ADD COLUMN additional_due_paise BIGINT NOT NULL DEFAULT 0 CHECK (additional_due_paise >= 0);
ALTER TABLE bookings ADD COLUMN refund_reference VARCHAR(120);
CREATE UNIQUE INDEX ux_booking_joining_reference ON bookings(owner_id, joining_reference);
CREATE UNIQUE INDEX ux_booking_refund_reference ON bookings(owner_id, refund_reference);

CREATE TABLE stay_deductions (
    booking_id UUID NOT NULL REFERENCES bookings(id),
    position_no INTEGER NOT NULL,
    reason VARCHAR(250) NOT NULL,
    amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
    PRIMARY KEY (booking_id, position_no)
);
CREATE TABLE stay_events (
    id UUID PRIMARY KEY,
    booking_id UUID NOT NULL REFERENCES bookings(id),
    actor_id UUID NOT NULL REFERENCES users(id),
    event_type VARCHAR(40) NOT NULL,
    effective_date DATE,
    notes VARCHAR(1000),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ix_stay_events_booking ON stay_events(booking_id, created_at);
