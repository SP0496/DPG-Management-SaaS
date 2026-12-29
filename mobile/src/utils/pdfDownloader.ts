import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Print from 'expo-print';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import { ApiClientError } from '../api/apiClient';
import { pgApi } from '../api/pgApi';
import { PaymentDocumentItem } from '../types/domain';

export type PdfAction = 'VIEW' | 'DOWNLOAD' | 'SHARE' | 'PRINT';

export interface PdfDownloadResult {
  filename: string;
  byteLength: number;
  isValidPdf: boolean;
  inline: boolean;
  action: PdfAction;
  localUri: string;
  savedUri: string | null;
  savedToDownloads: boolean;
  cancelledByUser?: boolean;
}

const SAF_DOWNLOADS_URI_STORE_KEY = 'stayledger_android_downloads_dir_uri_v1';
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function sanitizeDocToken(raw: string): string {
  const cleaned = (raw || 'DOCUMENT').replace(/[^A-Za-z0-9._-]/g, '-');
  return cleaned.replace(/-+/g, '-').replace(/^-|-$/g, '') || 'DOCUMENT';
}

export function formatStayLedgerPdfFilename(
  kind: 'INVOICE' | 'RECEIPT',
  reference: string,
  serverFilename?: string | null
): string {
  const trimmed = serverFilename?.trim();
  if (trimmed && /^(GrihaSutra|StayLedger)_(Invoice|Receipt)_/i.test(trimmed)) {
    const safeName = trimmed
      .replace(/^StayLedger_/i, 'GrihaSutra_')
      .replace(/[^A-Za-z0-9._-]/g, '-');
    return safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
  }
  const token = sanitizeDocToken(reference);
  return kind === 'INVOICE'
    ? `GrihaSutra_Invoice_${token}.pdf`
    : `GrihaSutra_Receipt_${token}.pdf`;
}

export const formatGrihaSutraPdfFilename = formatStayLedgerPdfFilename;

function stripPdfExtension(filename: string): string {
  return filename.toLowerCase().endsWith('.pdf') ? filename.slice(0, -4) : filename;
}

function startsWithPdfHeader(buffer: ArrayBuffer): boolean {
  if (!buffer || buffer.byteLength < 5) return false;
  const view = new Uint8Array(buffer, 0, 5);
  return (
    view[0] === 0x25 && // %
    view[1] === 0x50 && // P
    view[2] === 0x44 && // D
    view[3] === 0x46 && // F
    view[4] === 0x2d // -
  );
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return '';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET[(triplet >> 18) & 63];
    out += BASE64_ALPHABET[(triplet >> 12) & 63];
    out += has1 ? BASE64_ALPHABET[(triplet >> 6) & 63] : '=';
    out += has2 ? BASE64_ALPHABET[triplet & 63] : '=';
  }
  return out;
}

function toFriendlyPdfError(err: unknown): Error {
  if (err instanceof ApiClientError) {
    if (err.status === 401) {
      return new Error('Your session expired. Please sign in again to access this document.');
    }
    if (err.status === 403) {
      return new Error('You are not authorized to access this payment document.');
    }
    if (err.status === 400 || err.status === 404) {
      return new Error(
        err.message ||
          'Document unavailable. Invoices and receipts unlock only after verified payment.'
      );
    }
    return new Error(err.message || `Document download failed (${err.status}).`);
  }
  if (err instanceof Error) {
    if (/network|timed out|abort|fetch/i.test(err.message)) {
      return new Error(
        'Unable to download PDF due to a network interruption. Please check your connection and retry.'
      );
    }
    return err;
  }
  return new Error('Unable to process payment PDF document.');
}

async function ensureAppPdfDirectory(): Promise<string> {
  const root = FileSystem.documentDirectory || FileSystem.cacheDirectory;
  if (!root) {
    throw new Error('Local device storage directory is unavailable on this device.');
  }
  const normalizedRoot = root.endsWith('/') ? root : `${root}/`;
  const targetDir = `${normalizedRoot}grihasutra-docs/`;
  const info = await FileSystem.getInfoAsync(targetDir).catch(() => ({ exists: false }));
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });
  }
  return targetDir;
}

async function writeVerifiedLocalPdf(filename: string, base64Data: string): Promise<string> {
  const dir = await ensureAppPdfDirectory();
  const base = stripPdfExtension(filename);
  const candidateUri = `${dir}${base}.pdf`;

  try {
    await FileSystem.deleteAsync(candidateUri, { idempotent: true });
  } catch {
    // Overwrite writeAsStringAsync below will still replace content
  }

  await FileSystem.writeAsStringAsync(candidateUri, base64Data, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const info = await FileSystem.getInfoAsync(candidateUri).catch(() => ({ exists: true }));
  if (!info.exists) {
    throw new Error('Failed to write verified PDF to local app storage.');
  }
  return candidateUri;
}

function extractBasenameFromSafUri(uri: string): string {
  try {
    const decoded = decodeURIComponent(uri);
    const tail = decoded.split(/[/:]/).pop() ?? '';
    return tail.trim().toLowerCase();
  } catch {
    return '';
  }
}

async function resolveUniqueSafBaseName(dirUri: string, desiredFilename: string): Promise<string> {
  const rawBase = stripPdfExtension(desiredFilename);
  let existingNames = new Set<string>();
  try {
    const entries = await FileSystem.StorageAccessFramework.readDirectoryAsync(dirUri);
    existingNames = new Set(entries.map(extractBasenameFromSafUri).filter(Boolean));
  } catch {
    // Some Android providers restrict listing; proceed with primary name cleanly
    return rawBase;
  }

  if (!existingNames.has(`${rawBase.toLowerCase()}.pdf`) && !existingNames.has(rawBase.toLowerCase())) {
    return rawBase;
  }

  for (let index = 2; index <= 50; index += 1) {
    const candidate = `${rawBase}-${index}`;
    if (
      !existingNames.has(`${candidate.toLowerCase()}.pdf`) &&
      !existingNames.has(candidate.toLowerCase())
    ) {
      return candidate;
    }
  }
  return `${rawBase}-${Date.now()}`;
}

async function getSavedDownloadsDirectoryUri(): Promise<string | null> {
  try {
    const stored = await SecureStore.getItemAsync(SAF_DOWNLOADS_URI_STORE_KEY);
    return stored && stored.startsWith('content://') ? stored : null;
  } catch {
    return null;
  }
}

async function storeDownloadsDirectoryUri(uri: string | null): Promise<void> {
  try {
    if (!uri) {
      await SecureStore.deleteItemAsync(SAF_DOWNLOADS_URI_STORE_KEY);
    } else {
      await SecureStore.setItemAsync(SAF_DOWNLOADS_URI_STORE_KEY, uri);
    }
  } catch {
    // Ignore non-fatal SecureStore preference cache error
  }
}

async function savePdfToAndroidDownloads(
  desiredFilename: string,
  base64Data: string
): Promise<{
  finalFilename: string;
  savedUri: string | null;
  savedToDownloads: boolean;
  cancelledByUser: boolean;
}> {
  const { StorageAccessFramework } = FileSystem;
  let dirUri = await getSavedDownloadsDirectoryUri();

  const requestDownloadsPermission = async (): Promise<string | null> => {
    const initialUri = StorageAccessFramework.getUriForDirectoryInRoot('Download');
    const perm = await StorageAccessFramework.requestDirectoryPermissionsAsync(initialUri);
    if (!perm.granted || !perm.directoryUri) {
      return null;
    }
    await storeDownloadsDirectoryUri(perm.directoryUri);
    return perm.directoryUri;
  };

  if (!dirUri) {
    dirUri = await requestDownloadsPermission();
    if (!dirUri) {
      return {
        finalFilename: desiredFilename,
        savedUri: null,
        savedToDownloads: false,
        cancelledByUser: true,
      };
    }
  }

  const writeIntoSafDir = async (targetDirUri: string) => {
    const uniqueBase = await resolveUniqueSafBaseName(targetDirUri, desiredFilename);
    const finalFilename = `${uniqueBase}.pdf`;
    // StorageAccessFramework.createFileAsync expects the filename WITHOUT extension on Android
    const createdUri = await StorageAccessFramework.createFileAsync(
      targetDirUri,
      uniqueBase,
      'application/pdf'
    );
    await StorageAccessFramework.writeAsStringAsync(createdUri, base64Data, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return { finalFilename, createdUri };
  };

  try {
    const written = await writeIntoSafDir(dirUri);
    return {
      finalFilename: written.finalFilename,
      savedUri: written.createdUri,
      savedToDownloads: true,
      cancelledByUser: false,
    };
  } catch {
    // Cached SAF URI may have been revoked; clear and prompt user once more
    await storeDownloadsDirectoryUri(null);
    const freshUri = await requestDownloadsPermission();
    if (!freshUri) {
      return {
        finalFilename: desiredFilename,
        savedUri: null,
        savedToDownloads: false,
        cancelledByUser: true,
      };
    }
    const retryWritten = await writeIntoSafDir(freshUri);
    return {
      finalFilename: retryWritten.finalFilename,
      savedUri: retryWritten.createdUri,
      savedToDownloads: true,
      cancelledByUser: false,
    };
  }
}

async function openLocalPdf(localUri: string, dialogTitle: string): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      const contentUri = await FileSystem.getContentUriAsync(localUri);
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: contentUri,
        flags: 1, // Intent.FLAG_GRANT_READ_URI_PERMISSION
        type: 'application/pdf',
      });
      return;
    } catch {
      // Fallback to Android share chooser if no direct PDF viewer Activity resolved
    }
  }

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('No PDF viewer or sharing handler is available on this device.');
  }
  await Sharing.shareAsync(localUri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle,
  });
}

async function shareLocalPdf(localUri: string, dialogTitle: string): Promise<void> {
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('System PDF sharing is not supported on this device.');
  }
  await Sharing.shareAsync(localUri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle,
  });
}

async function printLocalPdf(localUri: string): Promise<void> {
  await Print.printAsync({ uri: localUri });
}

async function executePdfAction(
  fetcher: () => Promise<{ arrayBuffer: ArrayBuffer; contentType: string; filename: string }>,
  kind: 'INVOICE' | 'RECEIPT',
  reference: string,
  action: PdfAction,
  inline: boolean
): Promise<PdfDownloadResult> {
  let response: { arrayBuffer: ArrayBuffer; contentType: string; filename: string };
  try {
    response = await fetcher();
  } catch (err) {
    throw toFriendlyPdfError(err);
  }

  const isValidPdf = startsWithPdfHeader(response.arrayBuffer);
  if (!isValidPdf || response.arrayBuffer.byteLength < 10) {
    throw new Error('Downloaded file is corrupted or not a valid PDF document.');
  }

  const filename = formatStayLedgerPdfFilename(kind, reference, response.filename);
  const base64Data = arrayBufferToBase64(response.arrayBuffer);
  const localUri = await writeVerifiedLocalPdf(filename, base64Data);
  const dialogTitle = `${kind === 'INVOICE' ? 'GrihaSutra Invoice' : 'GrihaSutra Receipt'} ${reference}`;

  if (action === 'VIEW') {
    await openLocalPdf(localUri, dialogTitle);
    return {
      filename,
      byteLength: response.arrayBuffer.byteLength,
      isValidPdf: true,
      inline,
      action,
      localUri,
      savedUri: localUri,
      savedToDownloads: false,
    };
  }

  if (action === 'SHARE') {
    await shareLocalPdf(localUri, dialogTitle);
    return {
      filename,
      byteLength: response.arrayBuffer.byteLength,
      isValidPdf: true,
      inline: false,
      action,
      localUri,
      savedUri: localUri,
      savedToDownloads: false,
    };
  }

  if (action === 'PRINT') {
    await printLocalPdf(localUri);
    return {
      filename,
      byteLength: response.arrayBuffer.byteLength,
      isValidPdf: true,
      inline: false,
      action,
      localUri,
      savedUri: localUri,
      savedToDownloads: false,
    };
  }

  // action === 'DOWNLOAD'
  if (Platform.OS === 'android') {
    const safResult = await savePdfToAndroidDownloads(filename, base64Data);
    return {
      filename: safResult.finalFilename,
      byteLength: response.arrayBuffer.byteLength,
      isValidPdf: true,
      inline: false,
      action,
      localUri,
      savedUri: safResult.savedUri,
      savedToDownloads: safResult.savedToDownloads,
      cancelledByUser: safResult.cancelledByUser,
    };
  }

  // Non-Android fallback (iOS/Web): expose system Share/Save sheet from verified local PDF
  const canShare = await Sharing.isAvailableAsync().catch(() => false);
  if (canShare) {
    await Sharing.shareAsync(localUri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle,
    }).catch(() => undefined);
  }
  return {
    filename,
    byteLength: response.arrayBuffer.byteLength,
    isValidPdf: true,
    inline: false,
    action,
    localUri,
    savedUri: localUri,
    savedToDownloads: false,
  };
}

export async function downloadAndReportInvoicePdf(
  invoiceId: string,
  invoiceNumber: string,
  options?: {
    gatewayOrderId?: string;
    paymentId?: string;
    submissionId?: string;
    documentId?: string;
    inline?: boolean;
    action?: PdfAction;
  }
): Promise<PdfDownloadResult> {
  const inline = Boolean(options?.inline);
  const action: PdfAction = options?.action ?? (inline ? 'VIEW' : 'DOWNLOAD');
  const fetchPdf = () =>
    options?.documentId
      ? pgApi.downloadPaymentDocumentPdf(options.documentId, inline)
      : options?.gatewayOrderId
        ? pgApi.downloadGatewayOrderInvoicePdf(options.gatewayOrderId, inline)
        : options?.paymentId
          ? pgApi.downloadPaymentInvoicePdf(options.paymentId, inline)
          : options?.submissionId
            ? pgApi.downloadSubmissionInvoicePdf(options.submissionId, inline)
            : pgApi.downloadInvoicePdf(invoiceId, inline);

  return executePdfAction(fetchPdf, 'INVOICE', invoiceNumber, action, inline);
}

export async function downloadAndReportReceiptPdf(params: {
  submissionId?: string;
  paymentId?: string;
  gatewayOrderId?: string;
  documentId?: string;
  inline?: boolean;
  action?: PdfAction;
  receiptNumber: string;
}): Promise<PdfDownloadResult> {
  const inline = Boolean(params.inline);
  const action: PdfAction = params.action ?? (inline ? 'VIEW' : 'DOWNLOAD');
  const fetchPdf = () =>
    params.documentId
      ? pgApi.downloadPaymentDocumentPdf(params.documentId, inline)
      : params.gatewayOrderId
        ? pgApi.downloadGatewayOrderReceiptPdf(params.gatewayOrderId, inline)
        : params.submissionId
          ? pgApi.downloadSubmissionReceiptPdf(params.submissionId, inline)
          : pgApi.downloadPaymentReceiptPdf(params.paymentId!, inline);

  return executePdfAction(fetchPdf, 'RECEIPT', params.receiptNumber, action, inline);
}

export async function downloadAndReportPaymentDocument(
  doc: PaymentDocumentItem,
  options?: { inline?: boolean; action?: PdfAction }
): Promise<PdfDownloadResult> {
  const inline = Boolean(options?.inline);
  const action: PdfAction = options?.action ?? (inline ? 'VIEW' : 'DOWNLOAD');
  return executePdfAction(
    () => pgApi.downloadPaymentDocumentPdf(doc.id, inline),
    doc.documentType === 'INVOICE_PDF' ? 'INVOICE' : 'RECEIPT',
    doc.documentNumber,
    action,
    inline
  );
}

export function formatPdfActionFeedback(
  kindLabel: 'invoice' | 'receipt',
  result: PdfDownloadResult
): string {
  const sizeKb = Math.max(1, Math.round(result.byteLength / 1024));
  if (result.action === 'VIEW') {
    return `Opened ${kindLabel} PDF ${result.filename} (${sizeKb} KB).`;
  }
  if (result.action === 'SHARE') {
    return `Prepared ${kindLabel} PDF ${result.filename} for sharing.`;
  }
  if (result.action === 'PRINT') {
    return `Sent ${kindLabel} PDF ${result.filename} to Android Print.`;
  }
  if (result.cancelledByUser) {
    return `Downloads permission cancelled. Tap Download again and choose the Downloads folder to save ${result.filename}.`;
  }
  if (result.savedToDownloads) {
    return `Saved ${kindLabel} PDF ${result.filename} (${sizeKb} KB) to Downloads.`;
  }
  return `Saved ${kindLabel} PDF ${result.filename} (${sizeKb} KB) in app storage.`;
}
