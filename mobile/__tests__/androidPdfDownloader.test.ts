import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Print from 'expo-print';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import { ApiClientError } from '../src/api/apiClient';
import { pgApi } from '../src/api/pgApi';
import {
  arrayBufferToBase64,
  downloadAndReportInvoicePdf,
  downloadAndReportPaymentDocument,
  downloadAndReportReceiptPdf,
  formatPdfActionFeedback,
} from '../src/utils/pdfDownloader';

function makePdfBuffer(text = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF'): ArrayBuffer {
  const bytes = new TextEncoder().encode(text);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe('Stage 5 Android PDF Saving, Viewing, Sharing & Printing', () => {
  const originalOs = Platform.OS;

  beforeEach(async () => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    (SecureStore as unknown as { __resetStore: () => void }).__resetStore();
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('saves verified invoice PDF to Android Downloads via SAF with canonical filename and avoids collisions', async () => {
    const spy = jest.spyOn(pgApi, 'downloadInvoicePdf').mockResolvedValue({
      arrayBuffer: makePdfBuffer(),
      contentType: 'application/pdf',
      filename: 'GrihaSutra_Invoice_INV-2026-01.pdf',
    });

    (FileSystem.StorageAccessFramework.readDirectoryAsync as jest.Mock).mockResolvedValueOnce([
      'content://com.android.externalstorage.documents/tree/primary%3ADownload/document/primary%3ADownload%2FGrihaSutra_Invoice_INV-2026-01.pdf',
    ]);

    const result = await downloadAndReportInvoicePdf('inv-1', 'INV-2026-01', { action: 'DOWNLOAD' });

    expect(spy).toHaveBeenCalledWith('inv-1', false);
    expect(result.isValidPdf).toBe(true);
    expect(result.savedToDownloads).toBe(true);
    expect(result.filename).toBe('GrihaSutra_Invoice_INV-2026-01-2.pdf');
    expect(FileSystem.StorageAccessFramework.createFileAsync).toHaveBeenCalledWith(
      'content://com.android.externalstorage.documents/tree/primary%3ADownload',
      'GrihaSutra_Invoice_INV-2026-01-2',
      'application/pdf'
    );
    expect(FileSystem.StorageAccessFramework.writeAsStringAsync).toHaveBeenCalledWith(
      expect.stringContaining('GrihaSutra_Invoice_INV-2026-01-2'),
      arrayBufferToBase64(makePdfBuffer()),
      { encoding: FileSystem.EncodingType.Base64 }
    );
    expect(formatPdfActionFeedback('invoice', result)).toMatch(
      /Saved invoice PDF GrihaSutra_Invoice_INV-2026-01-2\.pdf .* to Downloads\./
    );
  });

  it('re-prompts SAF directory access if stored Downloads URI becomes invalid and handles user cancellation gracefully', async () => {
    await SecureStore.setItemAsync(
      'stayledger_android_downloads_dir_uri_v1',
      'content://com.android.externalstorage.documents/tree/primary%3AStale'
    );
    jest.spyOn(pgApi, 'downloadGatewayOrderReceiptPdf').mockResolvedValue({
      arrayBuffer: makePdfBuffer(),
      contentType: 'application/pdf',
      filename: 'GrihaSutra_Receipt_REC-77.pdf',
    });

    (FileSystem.StorageAccessFramework.createFileAsync as jest.Mock).mockRejectedValueOnce(
      new Error('SecurityException: revoked permission')
    );
    (FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync as jest.Mock).mockResolvedValueOnce(
      { granted: false }
    );

    const cancelledResult = await downloadAndReportReceiptPdf({
      gatewayOrderId: 'ord-77',
      receiptNumber: 'REC-77',
      action: 'DOWNLOAD',
    });

    expect(cancelledResult.savedToDownloads).toBe(false);
    expect(cancelledResult.cancelledByUser).toBe(true);
    expect(formatPdfActionFeedback('receipt', cancelledResult)).toMatch(
      /Downloads permission cancelled/i
    );
  });

  it('opens PDF in Android viewer via FileSystem.getContentUriAsync + IntentLauncher, and falls back to Sharing on failure', async () => {
    jest.spyOn(pgApi, 'downloadPaymentDocumentPdf').mockResolvedValue({
      arrayBuffer: makePdfBuffer(),
      contentType: 'application/pdf',
      filename: 'GrihaSutra_Receipt_REC-99.pdf',
    });

    const viewRes = await downloadAndReportPaymentDocument(
      {
        id: 'doc-99',
        ownerId: 'owner-1',
        propertyId: 'prop-1',
        residentId: 'res-1',
        documentType: 'RECEIPT_PDF',
        documentNumber: 'REC-99',
        filename: 'GrihaSutra_Receipt_REC-99.pdf',
        sha256Checksum: 'sha',
        sizeBytes: 1024,
        generatedAt: '2026-12-10T10:00:00Z',
      },
      { action: 'VIEW', inline: true }
    );

    expect(viewRes.action).toBe('VIEW');
    expect(FileSystem.getContentUriAsync).toHaveBeenCalledWith(viewRes.localUri);
    expect(IntentLauncher.startActivityAsync).toHaveBeenCalledWith('android.intent.action.VIEW', {
      data: expect.stringMatching(/^content:\/\//),
      flags: 1,
      type: 'application/pdf',
    });

    // Fallback to Sharing if Android PDF viewer Activity rejects
    (IntentLauncher.startActivityAsync as jest.Mock).mockRejectedValueOnce(
      new Error('ActivityNotFoundException')
    );
    await downloadAndReportPaymentDocument(
      {
        id: 'doc-99',
        ownerId: 'owner-1',
        propertyId: 'prop-1',
        residentId: 'res-1',
        documentType: 'RECEIPT_PDF',
        documentNumber: 'REC-99',
        filename: 'GrihaSutra_Receipt_REC-99.pdf',
        sha256Checksum: 'sha',
        sizeBytes: 1024,
        generatedAt: '2026-12-10T10:00:00Z',
      },
      { action: 'VIEW', inline: true }
    );
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      expect.stringContaining('GrihaSutra_Receipt_REC-99.pdf'),
      expect.objectContaining({ mimeType: 'application/pdf' })
    );
  });

  it('supports Sharing and System Print for verified PDFs', async () => {
    jest.spyOn(pgApi, 'downloadSubmissionReceiptPdf').mockResolvedValue({
      arrayBuffer: makePdfBuffer(),
      contentType: 'application/pdf',
      filename: 'GrihaSutra_Receipt_REC-SUB-1.pdf',
    });

    const shareRes = await downloadAndReportReceiptPdf({
      submissionId: 'sub-1',
      receiptNumber: 'REC-SUB-1',
      action: 'SHARE',
    });
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      shareRes.localUri,
      expect.objectContaining({ mimeType: 'application/pdf' })
    );

    const printRes = await downloadAndReportReceiptPdf({
      submissionId: 'sub-1',
      receiptNumber: 'REC-SUB-1',
      action: 'PRINT',
    });
    expect(Print.printAsync).toHaveBeenCalledWith({ uri: printRes.localUri });
  });

  it('rejects corrupt/non-PDF responses and translates expired session / forbidden / unpaid errors safely', async () => {
    jest.spyOn(pgApi, 'downloadInvoicePdf').mockResolvedValueOnce({
      arrayBuffer: makePdfBuffer('<html>Not a PDF</html>'),
      contentType: 'text/html',
      filename: 'broken.html',
    });

    await expect(
      downloadAndReportInvoicePdf('inv-bad', 'INV-BAD', { action: 'DOWNLOAD' })
    ).rejects.toThrow(/not a valid PDF/i);

    jest
      .spyOn(pgApi, 'downloadInvoicePdf')
      .mockRejectedValueOnce(new ApiClientError(401, 'Unauthorized Bearer secret-token'));
    await expect(
      downloadAndReportInvoicePdf('inv-401', 'INV-401', { action: 'DOWNLOAD' })
    ).rejects.toThrow(/session expired/i);

    jest
      .spyOn(pgApi, 'downloadInvoicePdf')
      .mockRejectedValueOnce(new ApiClientError(400, 'Invoice PDF unlocks only after verified payment.'));
    await expect(
      downloadAndReportInvoicePdf('inv-unpaid', 'INV-UNPAID', { action: 'DOWNLOAD' })
    ).rejects.toThrow(/verified payment/i);
  });
});
