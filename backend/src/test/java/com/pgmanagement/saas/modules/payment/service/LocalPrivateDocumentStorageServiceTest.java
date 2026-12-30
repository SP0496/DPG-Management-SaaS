package com.pgmanagement.saas.modules.payment.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;
import org.mockito.Mockito;

import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.OpenOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;

class LocalPrivateDocumentStorageServiceTest {

    @TempDir
    Path tempDir;

    @Test
    void storesReadsAndRejectsPathTraversal() {
        LocalPrivateDocumentStorageService storage =
                new LocalPrivateDocumentStorageService(tempDir.toString());

        byte[] samplePdf = "%PDF-1.4\n%%EOF\n".getBytes(StandardCharsets.US_ASCII);
        DocumentStorageService.StoredDocument stored =
                storage.storePdf("owner-1/2026-12/StayLedger_Invoice_INV-1234.pdf", samplePdf);

        assertEquals("owner-1/2026-12/StayLedger_Invoice_INV-1234.pdf", stored.relativePath());
        assertEquals(64, stored.sha256Checksum().length());
        assertEquals(samplePdf.length, stored.sizeBytes());
        assertTrue(storage.exists(stored.relativePath()));
        assertArrayEquals(samplePdf, storage.readPdf(stored.relativePath()));

        assertThrows(SecurityException.class, () ->
                storage.storePdf("../escape.pdf", samplePdf));
        assertThrows(SecurityException.class, () ->
                storage.readPdf("../../secret.txt"));
        assertFalse(storage.exists("owner-1/missing.pdf"));
    }

    @Test
    void fallbackMoveAfterAtomicMoveNotSupportedWritesOnceAndPreservesChecksum() throws Exception {
        LocalPrivateDocumentStorageService storage =
                new LocalPrivateDocumentStorageService(tempDir.toString());

        String relativePath = "owner-1/2026-12/fallback.pdf";
        byte[] samplePdf = "%PDF-1.4\nfallback-test\n%%EOF\n".getBytes(StandardCharsets.US_ASCII);
        String expectedSha256 = HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(samplePdf));
        Path target = tempDir.toAbsolutePath().normalize().resolve(relativePath).normalize();

        DocumentStorageService.StoredDocument stored;
        try (MockedStatic<Files> mockedFiles = Mockito.mockStatic(Files.class, Mockito.CALLS_REAL_METHODS)) {
            mockedFiles.when(() -> Files.move(
                            any(Path.class),
                            eq(target),
                            eq(StandardCopyOption.REPLACE_EXISTING),
                            eq(StandardCopyOption.ATOMIC_MOVE)))
                    .thenThrow(new AtomicMoveNotSupportedException(null, target.toString(), "Atomic move unsupported"));

            stored = storage.storePdf(relativePath, samplePdf);

            mockedFiles.verify(() -> Files.write(any(Path.class), eq(samplePdf), any(OpenOption[].class)), times(1));
            mockedFiles.verify(() -> Files.move(
                    any(Path.class),
                    eq(target),
                    eq(StandardCopyOption.REPLACE_EXISTING),
                    eq(StandardCopyOption.ATOMIC_MOVE)), times(1));
            mockedFiles.verify(() -> Files.move(
                    any(Path.class),
                    eq(target),
                    eq(StandardCopyOption.REPLACE_EXISTING)), times(1));
        }

        assertEquals(relativePath, stored.relativePath());
        assertEquals(expectedSha256, stored.sha256Checksum());
        assertEquals(samplePdf.length, stored.sizeBytes());
        assertArrayEquals(samplePdf, storage.readPdf(relativePath));

        try (Stream<Path> files = Files.list(target.getParent())) {
            assertTrue(files.noneMatch(path -> {
                String name = path.getFileName().toString();
                return name.startsWith(".tmp-") && name.endsWith(".pdf");
            }));
        }
    }
}
