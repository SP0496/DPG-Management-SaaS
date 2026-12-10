package com.pgmanagement.saas.modules.payment.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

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
}
