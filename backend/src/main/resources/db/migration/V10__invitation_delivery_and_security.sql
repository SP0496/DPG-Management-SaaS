ALTER TABLE resident_invitations ADD COLUMN room_id UUID REFERENCES rooms(id);
ALTER TABLE resident_invitations ADD COLUMN bed_id UUID REFERENCES beds(id);
ALTER TABLE resident_invitations ADD COLUMN failed_attempts INT NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0);
ALTER TABLE resident_invitations ADD COLUMN delivery_status VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE resident_invitations ADD COLUMN provider_message_id VARCHAR(255);
CREATE UNIQUE INDEX uq_invitation_provider_message ON resident_invitations(provider_message_id);
CREATE INDEX idx_invitation_rate_limit ON resident_invitations(resident_user_id, created_at);
