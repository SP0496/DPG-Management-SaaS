-- A zero day count means one calendar month, never a fixed 30 days.
ALTER TABLE properties ADD COLUMN notice_period_days INTEGER NOT NULL DEFAULT 0
    CHECK (notice_period_days IN (0, 15, 45));
ALTER TABLE properties ADD COLUMN notice_deadline_day INTEGER NOT NULL DEFAULT 7
    CHECK (notice_deadline_day IN (5, 7, 10));
ALTER TABLE bookings ADD COLUMN notice_due_date DATE;
ALTER TABLE bookings ADD COLUMN notice_submitted_date DATE;
