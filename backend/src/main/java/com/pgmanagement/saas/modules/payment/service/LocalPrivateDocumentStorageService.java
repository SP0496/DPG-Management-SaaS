package com.pgmanagement.saas.modules.payment.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * Stores generated PDFs in a private backend directory outside public web roots
 * with canonical path traversal checks and SHA-256 integrity checksums.
 */
@Service
public class LocalPrivateDocumentStorageService implements DocumentStorageService {

    private final Path rootDir;

    public LocalPrivateDocumentStorageService(
            @Value("${app.storage.documents-dir:./data/stayledger-documents}") String documentsDir) {
        this.rootDir = Paths.get(documentsDir).toAbsolutePath().normalize();
    }

    @Override
    public StoredDocument storePdf(String relativePath, byte[] pdfBytes) {
        if (pdfBytes == null || pdfBytes.length < 5) {
            throw new IllegalArgumentException("Invalid empty PDF payload");
        }
        Path target = resolveSafePath(relativePath);
        try {
            Files.createDirectories(target.getParent());
            Path tempFile = Files.createTempFile(target.getParent(), ".tmp-", ".pdf");
            try {
                Files.write(tempFile, pdfBytes);
                Files.move(tempFile, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (IOException atomicFallback) {
                Files.write(tempFile, pdfBytes);
                Files.move(tempFile, target, StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(tempFile);
            }
            return new StoredDocument(normalizeRelativePath(relativePath), sha256Hex(pdfBytes), pdfBytes.length);
        } catch (IOException ex) {
            throw new UncheckedIOException("Failed to store PDF document privately: " + relativePath, ex);
        }
    }

    @Override
    public byte[] readPdf(String relativePath) {
        Path target = resolveSafePath(relativePath);
        try {
            return Files.readAllBytes(target);
        } catch (IOException ex) {
            throw new UncheckedIOException("Failed to read stored PDF document: " + relativePath, ex);
        }
    }

    @Override
    public boolean exists(String relativePath) {
        if (relativePath == null || relativePath.isBlank()) {
            return false;
        }
        Path target = resolveSafePath(relativePath);
        return Files.isRegularFile(target);
    }

    private Path resolveSafePath(String relativePath) {
        if (relativePath == null || relativePath.isBlank()) {
            throw new SecurityException("Document storage path cannot be blank");
        }
        String sanitized = relativePath.replace('\\', '/').trim();
        while (sanitized.startsWith("/")) {
            sanitized = sanitized.substring(1);
        }
        Path resolved = rootDir.resolve(sanitized).normalize();
        if (!resolved.startsWith(rootDir)) {
            throw new SecurityException("Blocked unsafe path traversal outside private document storage");
        }
        return resolved;
    }

    private String normalizeRelativePath(String relativePath) {
        String sanitized = relativePath.replace('\\', '/').trim();
        while (sanitized.startsWith("/")) {
            sanitized = sanitized.substring(1);
        }
        return sanitized;
    }

    private String sha256Hex(byte[] bytes) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(bytes));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
