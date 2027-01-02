package com.pgmanagement.saas.modules.owner.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.auth.otp.OtpService;
import com.pgmanagement.saas.shared.exception.BadRequestException;
import com.pgmanagement.saas.shared.exception.ResourceNotFoundException;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

@Service
public class BankService {
    private final JdbcTemplate sql;
    private final ObjectMapper json;
    private final OtpService otp;
    private final SecretKeySpec secretKeySpec;
    private final SecureRandom random = new SecureRandom();

    public BankService(JdbcTemplate sql, ObjectMapper json, OtpService otp,
                       @Value("${BANK_ENCRYPTION_KEY:}") String key,
                       Environment environment) {
        this.sql = sql;
        this.json = json;
        this.otp = otp;
        boolean requireKey = environment.acceptsProfiles(Profiles.of("prod", "production"))
                || !environment.acceptsProfiles(Profiles.of("dev", "test"));
        if (key == null || key.isBlank()) {
            if (requireKey) {
                throw new IllegalStateException(
                        "BANK_ENCRYPTION_KEY must be configured as a valid 32-byte Base64 key");
            }
            this.secretKeySpec = null;
        } else {
            byte[] bytes;
            try {
                bytes = Base64.getDecoder().decode(key.trim());
            } catch (IllegalArgumentException ex) {
                throw new IllegalStateException("BANK_ENCRYPTION_KEY must be valid Base64");
            }
            if (bytes.length != 32) {
                throw new IllegalStateException("BANK_ENCRYPTION_KEY must decode to exactly 32 bytes");
            }
            this.secretKeySpec = new SecretKeySpec(bytes, "AES");
        }
    }

    public record Change(
            @NotBlank @Size(max = 150) String accountHolder,
            @NotBlank @Size(max = 120) String bankName,
            @NotBlank @Pattern(regexp = "[0-9]{9,18}") String accountNumber,
            @NotBlank String confirmAccountNumber,
            @NotBlank @Pattern(regexp = "[A-Z]{4}0[A-Z0-9]{6}") String ifsc,
            @NotBlank @Pattern(regexp = "[A-Za-z0-9][A-Za-z0-9._-]{1,79}@[A-Za-z0-9][A-Za-z0-9.-]{1,39}") String upiId,
            @NotBlank @Pattern(regexp = "SAVINGS|CURRENT") String accountType,
            @NotBlank @Pattern(regexp = "[0-9]{6}") String otp,
            @NotBlank @Size(max = 100) String challengeId) {
        @Override public String toString() { return "Bank change [redacted]"; }
    }

    private record Details(String holder, String bank, String account, String ifsc, String upi, String type) {
        @Override public String toString() { return "Bank details [redacted]"; }
    }

    public record Summary(String bankName, String accountNumber, String upiId, boolean verified) {}
    public record Beneficiary(UUID id, String holder, String upi) {}
    private record Revision(UUID id, Details details, boolean verified) {}

    public com.pgmanagement.saas.modules.auth.otp.OtpRequestResult requestChangeOtp(UUID owner) {
        return otp.requestBankOtp(sql.queryForObject("SELECT phone FROM users WHERE id = ?", String.class, owner));
    }

    @Transactional
    public Summary save(UUID owner, Change change) {
        if (!change.accountNumber().equals(change.confirmAccountNumber())) {
            throw new BadRequestException("Account numbers must match");
        }
        String phone = sql.queryForObject("SELECT phone FROM users WHERE id = ? FOR UPDATE", String.class, owner);
        otp.verifyBankOtp(phone, change.otp(), change.challengeId());
        UUID id = UUID.randomUUID();
        Details details = new Details(change.accountHolder().trim(), change.bankName().trim(),
                change.accountNumber(), change.ifsc(), change.upiId(), change.accountType());
        int revision = sql.queryForObject(
                "SELECT COALESCE(MAX(revision),0)+1 FROM owner_bank_revisions WHERE owner_id=?", Integer.class, owner);
        sql.update("INSERT INTO owner_bank_revisions(id, owner_id, revision, encrypted_details) VALUES(?,?,?,?)",
                id, owner, revision, encrypt(owner, id, details));
        return summary(owner);
    }

    public Summary summary(UUID owner) {
        Revision current = latest(owner).orElseThrow(() -> new ResourceNotFoundException("No banking details saved"));
        Details d = current.details();
        return new Summary(d.bank(), "****" + d.account().substring(d.account().length() - 4),
                "****" + d.upi().substring(d.upi().indexOf('@')), current.verified());
    }

    public Optional<Beneficiary> verified(UUID owner) {
        return latest(owner).filter(Revision::verified)
                .map(r -> new Beneficiary(r.id(), r.details().holder(), r.details().upi()));
    }

    private Optional<Revision> latest(UUID owner) {
        return sql.query("""
                SELECT id, encrypted_details, verified_at, verification_reference FROM owner_bank_revisions
                WHERE owner_id=? ORDER BY revision DESC LIMIT 1
                """, (rs, row) -> {
            UUID id = rs.getObject(1, UUID.class);
            String verificationRef = rs.getString(4);
            return new Revision(id, decrypt(owner, id, rs.getString(2)),
                    rs.getTimestamp(3) != null && verificationRef != null && !verificationRef.isBlank());
        }, owner).stream().findFirst();
    }

    private Cipher cipher(int mode, UUID owner, UUID id, byte[] nonce) throws Exception {
        if (secretKeySpec == null) {
            throw new IllegalStateException("BANK_ENCRYPTION_KEY is not configured");
        }
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode, secretKeySpec, new GCMParameterSpec(128, nonce));
        cipher.updateAAD((owner + "/" + id).getBytes(StandardCharsets.UTF_8));
        return cipher;
    }

    private String encrypt(UUID owner, UUID id, Details details) {
        try {
            byte[] nonce = new byte[12];
            random.nextBytes(nonce);
            byte[] data = cipher(Cipher.ENCRYPT_MODE, owner, id, nonce).doFinal(json.writeValueAsBytes(details));
            return Base64.getEncoder().encodeToString(ByteBuffer.allocate(nonce.length + data.length)
                    .put(nonce).put(data).array());
        } catch (Exception ex) {
            throw new ServiceUnavailableException("Bank encryption unavailable");
        }
    }

    private Details decrypt(UUID owner, UUID id, String encoded) {
        try {
            ByteBuffer data = ByteBuffer.wrap(Base64.getDecoder().decode(encoded));
            byte[] nonce = new byte[12];
            data.get(nonce);
            byte[] decrypted = cipher(Cipher.DECRYPT_MODE, owner, id, nonce)
                    .doFinal(data.array(), data.position(), data.remaining());
            return json.readValue(decrypted, Details.class);
        } catch (Exception ex) {
            throw new ServiceUnavailableException("Bank details unavailable");
        }
    }
}
