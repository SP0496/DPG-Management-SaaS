CREATE TABLE owner_bank_revisions (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id),
    revision INTEGER NOT NULL,
    encrypted_details TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    verified_at TIMESTAMP WITH TIME ZONE,
    verification_reference VARCHAR(150),
    UNIQUE(owner_id, revision),
    CHECK ((verified_at IS NULL AND verification_reference IS NULL) OR
           (verified_at IS NOT NULL AND verification_reference IS NOT NULL))
);

CREATE TABLE upi_intents (
    reference UUID PRIMARY KEY,
    invoice_id UUID NOT NULL REFERENCES rent_invoices(id),
    beneficiary_id UUID NOT NULL REFERENCES owner_bank_revisions(id),
    amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    submission_id UUID UNIQUE REFERENCES payment_submissions(id)
);
