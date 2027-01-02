package com.pgmanagement.saas.modules.owner.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pgmanagement.saas.modules.auth.otp.OtpService;
import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.mock.env.MockEnvironment;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class BankServiceTest {
    private static final String VALID_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";

    @Test
    void rejectsBlankKeyAtStartupInProdProductionCombinedAndUnrecognizedProfiles() {
        JdbcTemplate sql = mock(JdbcTemplate.class);
        ObjectMapper json = new ObjectMapper();
        OtpService otp = mock(OtpService.class);

        for (String[] profiles : new String[][]{{"prod"}, {"production"}, {"prod", "dev"}, {}}) {
            MockEnvironment env = environmentWithProfiles(profiles);
            assertThatThrownBy(() -> new BankService(sql, json, otp, "", env))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessage("BANK_ENCRYPTION_KEY must be configured as a valid 32-byte Base64 key");
            assertThatThrownBy(() -> new BankService(sql, json, otp, "   ", env))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessage("BANK_ENCRYPTION_KEY must be configured as a valid 32-byte Base64 key");
            assertThatThrownBy(() -> new BankService(sql, json, otp, null, env))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessage("BANK_ENCRYPTION_KEY must be configured as a valid 32-byte Base64 key");
        }
    }

    @Test
    void allowsBlankKeyLazilyInDevAndTestAndThrowsServiceUnavailableOnSaveOrSummary() throws Exception {
        for (String profile : new String[]{"dev", "test"}) {
            JdbcTemplate sql = mock(JdbcTemplate.class);
            OtpService otp = mock(OtpService.class);
            BankService service = new BankService(sql, new ObjectMapper(), otp, "", environmentWithProfiles(profile));
            UUID ownerId = UUID.randomUUID();
            UUID revisionId = UUID.randomUUID();

            when(sql.queryForObject(anyString(), eq(String.class), eq(ownerId))).thenReturn("+919800001111");
            when(sql.queryForObject(anyString(), eq(Integer.class), eq(ownerId))).thenReturn(1);

            BankService.Change change = sampleChange();
            assertThatThrownBy(() -> service.save(ownerId, change))
                    .isInstanceOf(ServiceUnavailableException.class)
                    .hasMessage("Bank encryption unavailable");

            stubSingleRevisionRow(sql, ownerId, revisionId, "AAAAAAAAAAAAAAAAAAAA", false);
            assertThatThrownBy(() -> service.summary(ownerId))
                    .isInstanceOf(ServiceUnavailableException.class)
                    .hasMessage("Bank details unavailable");
        }
    }

    @Test
    void rejectsInvalidBase64AndWrongByteLengthKeysInAllProfiles() {
        JdbcTemplate sql = mock(JdbcTemplate.class);
        ObjectMapper json = new ObjectMapper();
        OtpService otp = mock(OtpService.class);

        for (String profile : new String[]{"prod", "dev"}) {
            MockEnvironment env = environmentWithProfiles(profile);
            String invalidBase64 = "not!valid!base64!!!";
            assertThatThrownBy(() -> new BankService(sql, json, otp, invalidBase64, env))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessage("BANK_ENCRYPTION_KEY must be valid Base64")
                    .hasMessageNotContaining(invalidBase64);

            for (int length : new int[]{16, 31, 33}) {
                String wrongLength = Base64.getEncoder().encodeToString(new byte[length]);
                assertThatThrownBy(() -> new BankService(sql, json, otp, wrongLength, env))
                        .isInstanceOf(IllegalStateException.class)
                        .hasMessage("BANK_ENCRYPTION_KEY must decode to exactly 32 bytes")
                        .hasMessageNotContaining(wrongLength);
            }
        }
    }

    @Test
    void acceptsValid32ByteBase64KeyWithSurroundingWhitespace() {
        BankService service = new BankService(
                mock(JdbcTemplate.class),
                new ObjectMapper(),
                mock(OtpService.class),
                "  " + VALID_KEY + "  ",
                environmentWithProfiles("prod"));
        assertThatCode(() -> service.verified(UUID.randomUUID())).doesNotThrowAnyException();
    }

    @Test
    void saveSummaryAndVerifiedRoundTripMasksDetailsWhenUnmaskedSummaryNotRequested() throws Exception {
        JdbcTemplate sql = mock(JdbcTemplate.class);
        OtpService otp = mock(OtpService.class);
        BankService service = new BankService(sql, new ObjectMapper(), otp, VALID_KEY, environmentWithProfiles("prod"));

        UUID ownerId = UUID.randomUUID();
        BankService.Change change = sampleChange();

        when(sql.queryForObject(anyString(), eq(String.class), eq(ownerId))).thenReturn("+919800001111");
        when(sql.queryForObject(anyString(), eq(Integer.class), eq(ownerId))).thenReturn(1);

        ArgumentCaptor<UUID> idCaptor = ArgumentCaptor.forClass(UUID.class);
        ArgumentCaptor<String> encryptedCaptor = ArgumentCaptor.forClass(String.class);

        when(sql.update(anyString(), idCaptor.capture(), eq(ownerId), eq(1), encryptedCaptor.capture()))
                .thenReturn(1);
        when(sql.query(anyString(), any(RowMapper.class), eq(ownerId))).thenAnswer(invocation -> {
            UUID storedId = idCaptor.getValue();
            String encrypted = encryptedCaptor.getValue();
            RowMapper<?> mapper = invocation.getArgument(1);
            ResultSet rs = mockRevisionResultSet(storedId, encrypted, true);
            return List.of(mapper.mapRow(rs, 0));
        });

        BankService.Summary summary = service.save(ownerId, change);
        verify(otp).verifyBankOtp("+919800001111", "123456", "challenge-1");
        assertThat(summary.bankName()).isEqualTo("HDFC Bank");
        assertThat(summary.accountNumber()).isEqualTo("****9012");
        assertThat(summary.upiId()).isEqualTo("****@hdfcbank");
        assertThat(summary.verified()).isTrue();
        assertThat(encryptedCaptor.getValue()).doesNotContain("123456789012");
        assertThat(encryptedCaptor.getValue()).doesNotContain("owner@hdfcbank");

        Optional<BankService.Beneficiary> beneficiary = service.verified(ownerId);
        assertThat(beneficiary).isPresent();
        assertThat(beneficiary.get().id()).isEqualTo(idCaptor.getValue());
        assertThat(beneficiary.get().holder()).isEqualTo("Asha Rao");
        assertThat(beneficiary.get().upi()).isEqualTo("owner@hdfcbank");
    }

    @Test
    void aadMismatchRejectsCiphertextUnderDifferentOwnerOrRevisionId() throws Exception {
        JdbcTemplate sql = mock(JdbcTemplate.class);
        OtpService otp = mock(OtpService.class);
        BankService service = new BankService(sql, new ObjectMapper(), otp, VALID_KEY, environmentWithProfiles("prod"));

        UUID ownerA = UUID.randomUUID();
        UUID ownerB = UUID.randomUUID();
        BankService.Change change = sampleChange();

        when(sql.queryForObject(anyString(), eq(String.class), eq(ownerA))).thenReturn("+919800001111");
        when(sql.queryForObject(anyString(), eq(Integer.class), eq(ownerA))).thenReturn(1);

        ArgumentCaptor<UUID> idCaptor = ArgumentCaptor.forClass(UUID.class);
        ArgumentCaptor<String> encryptedCaptor = ArgumentCaptor.forClass(String.class);
        when(sql.update(anyString(), idCaptor.capture(), eq(ownerA), eq(1), encryptedCaptor.capture()))
                .thenReturn(1);
        when(sql.query(anyString(), any(RowMapper.class), eq(ownerA))).thenAnswer(invocation -> {
            RowMapper<?> mapper = invocation.getArgument(1);
            return List.of(mapper.mapRow(mockRevisionResultSet(idCaptor.getValue(), encryptedCaptor.getValue(), true), 0));
        });

        service.save(ownerA, change);
        UUID idA = idCaptor.getValue();
        String ciphertext = encryptedCaptor.getValue();

        // Different owner, same revision id
        stubSingleRevisionRow(sql, ownerB, idA, ciphertext, true);
        assertThatThrownBy(() -> service.summary(ownerB))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessage("Bank details unavailable");

        // Same owner, different revision id
        stubSingleRevisionRow(sql, ownerA, UUID.randomUUID(), ciphertext, true);
        assertThatThrownBy(() -> service.summary(ownerA))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessage("Bank details unavailable");
    }

    @Test
    void latestTreatsNullOrBlankVerificationReferenceAndMissingTimestampAsUnverified() throws Exception {
        JdbcTemplate sql = mock(JdbcTemplate.class);
        OtpService otp = mock(OtpService.class);
        BankService service = new BankService(sql, new ObjectMapper(), otp, VALID_KEY, environmentWithProfiles("prod"));

        UUID ownerId = UUID.randomUUID();
        when(sql.queryForObject(anyString(), eq(String.class), eq(ownerId))).thenReturn("+919800001111");
        when(sql.queryForObject(anyString(), eq(Integer.class), eq(ownerId))).thenReturn(1);

        ArgumentCaptor<UUID> idCaptor = ArgumentCaptor.forClass(UUID.class);
        ArgumentCaptor<String> encryptedCaptor = ArgumentCaptor.forClass(String.class);
        when(sql.update(anyString(), idCaptor.capture(), eq(ownerId), eq(1), encryptedCaptor.capture()))
                .thenReturn(1);
        when(sql.query(anyString(), any(RowMapper.class), eq(ownerId))).thenAnswer(invocation -> {
            RowMapper<?> mapper = invocation.getArgument(1);
            return List.of(mapper.mapRow(
                    mockRevisionResultSet(idCaptor.getValue(), encryptedCaptor.getValue(), Timestamp.from(Instant.now()), null),
                    0));
        });

        BankService.Summary afterSave = service.save(ownerId, sampleChange());
        assertThat(afterSave.verified()).isFalse();
        UUID revisionId = idCaptor.getValue();
        String ciphertext = encryptedCaptor.getValue();

        // (a) Non-null verified_at with SQL NULL verification_reference
        stubSingleRevisionRow(sql, ownerId, revisionId, ciphertext, Timestamp.from(Instant.now()), null);
        assertThatCode(() -> assertThat(service.summary(ownerId).verified()).isFalse()).doesNotThrowAnyException();
        assertThat(service.verified(ownerId)).isEmpty();

        // (b) Non-null verified_at with blank verification_reference
        stubSingleRevisionRow(sql, ownerId, revisionId, ciphertext, Timestamp.from(Instant.now()), "   ");
        assertThatCode(() -> assertThat(service.summary(ownerId).verified()).isFalse()).doesNotThrowAnyException();
        assertThat(service.verified(ownerId)).isEmpty();

        // (c) NULL verified_at with non-blank verification_reference
        stubSingleRevisionRow(sql, ownerId, revisionId, ciphertext, null, "UTR-VERIFY-1");
        assertThatCode(() -> assertThat(service.summary(ownerId).verified()).isFalse()).doesNotThrowAnyException();
        assertThat(service.verified(ownerId)).isEmpty();

        // Control: both verified_at and verification_reference present -> verified
        stubSingleRevisionRow(sql, ownerId, revisionId, ciphertext, Timestamp.from(Instant.now()), "UTR-VERIFY-1");
        assertThat(service.summary(ownerId).verified()).isTrue();
        assertThat(service.verified(ownerId)).isPresent();
    }

    private static BankService.Change sampleChange() {
        return new BankService.Change(
                "Asha Rao",
                "HDFC Bank",
                "123456789012",
                "123456789012",
                "HDFC0001234",
                "owner@hdfcbank",
                "SAVINGS",
                "123456",
                "challenge-1");
    }

    private static void stubSingleRevisionRow(
            JdbcTemplate sql,
            UUID ownerId,
            UUID revisionId,
            String encryptedDetails,
            boolean verified) {
        stubSingleRevisionRow(
                sql,
                ownerId,
                revisionId,
                encryptedDetails,
                verified ? Timestamp.from(Instant.now()) : null,
                verified ? "UTR-VERIFY-1" : "");
    }

    private static void stubSingleRevisionRow(
            JdbcTemplate sql,
            UUID ownerId,
            UUID revisionId,
            String encryptedDetails,
            Timestamp verifiedAt,
            String verificationReference) {
        when(sql.query(anyString(), any(RowMapper.class), eq(ownerId))).thenAnswer(invocation -> {
            RowMapper<?> mapper = invocation.getArgument(1);
            return List.of(mapper.mapRow(
                    mockRevisionResultSet(revisionId, encryptedDetails, verifiedAt, verificationReference), 0));
        });
    }

    private static ResultSet mockRevisionResultSet(UUID revisionId, String encryptedDetails, boolean verified)
            throws Exception {
        return mockRevisionResultSet(
                revisionId,
                encryptedDetails,
                verified ? Timestamp.from(Instant.now()) : null,
                verified ? "UTR-VERIFY-1" : "");
    }

    private static ResultSet mockRevisionResultSet(
            UUID revisionId,
            String encryptedDetails,
            Timestamp verifiedAt,
            String verificationReference) throws Exception {
        ResultSet rs = mock(ResultSet.class);
        when(rs.getObject(1, UUID.class)).thenReturn(revisionId);
        when(rs.getString(2)).thenReturn(encryptedDetails);
        when(rs.getTimestamp(3)).thenReturn(verifiedAt);
        when(rs.getString(4)).thenReturn(verificationReference);
        return rs;
    }

    private static MockEnvironment environmentWithProfiles(String... profiles) {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles(profiles);
        return environment;
    }
}
