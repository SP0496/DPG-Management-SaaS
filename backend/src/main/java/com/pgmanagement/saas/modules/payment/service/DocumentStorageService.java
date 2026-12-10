package com.pgmanagement.saas.modules.payment.service;

public interface DocumentStorageService {

    StoredDocument storePdf(String relativePath, byte[] pdfBytes);

    byte[] readPdf(String relativePath);

    boolean exists(String relativePath);

    record StoredDocument(String relativePath, String sha256Checksum, long sizeBytes) {
    }
}
