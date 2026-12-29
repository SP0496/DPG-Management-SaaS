import ReceiptIndianRupee from 'lucide-react-native/icons/receipt-indian-rupee';
import React, { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { usePortalData } from '../../context/PortalDataContext';
import { formatDateShort as date } from '../../utils/displayFormatters';
import { colors, ReceiptHeading, Badge, Button, Field, Link, Page, Pair, Sheet, money, t, useTenantNav } from './TenantUI';
import {
  downloadAndReportInvoicePdf,
  downloadAndReportPaymentDocument,
  downloadAndReportReceiptPdf,
  formatPdfActionFeedback,
  PdfAction,
} from '../../utils/pdfDownloader';

export function PaymentHistoryScreen() {
  const {
    payments,
    paymentsMeta,
    fetchPayments,
    paymentSubmissions,
    paymentDocuments,
    activeReceipt,
    clearActiveReceipt,
    fetchPaymentReceipt,
    downloadPaymentReceipt,
    assignedRoom,
    bookings,
  } = usePortalData();
  const nav = useTenantNav();
  const currentBookingId =
    assignedRoom?.bookingId ??
    bookings.find((b) => b.status === 'ACTIVE' || b.status === 'PENDING' || b.status === 'NOTICE_GIVEN')?.id;
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string>();
  const [feedback, setFeedback] = useState('');
  async function run(key: string, action: () => Promise<string | void>) {
    setBusy(key);
    setFeedback('');
    try {
      setFeedback((await action()) || '');
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Unable to load this record. Try again.');
    } finally {
      setBusy(undefined);
    }
  }
  function action(id: string, label: string, fn: () => Promise<string | void>) {
    return (
      <Link key={id} disabled={busy === id} testID={id} onPress={() => run(id, fn)}>
        {label}
      </Link>
    );
  }
  async function share(paymentId: string) {
    const html = await downloadPaymentReceipt(paymentId);
    await Share.share({ title: 'GrihaSutra Payment Receipt', message: html });
  }
  const receipt = activeReceipt;
  return (
    <Page>
      <View style={t.card}>
        <Field
          testID="payment-history-search"
          label="Search by reference or notes"
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
        />
        <Button
          secondary
          onPress={() =>
            run('search', async () => {
              await fetchPayments({ search: search.trim() || undefined, page: 0 });
              setQuery(search.trim());
            })
          }
        >
          Search History
        </Button>
      </View>
      {!!feedback && (
        <Text style={t.body} accessibilityLiveRegion="polite">
          {feedback}
        </Text>
      )}
      {!payments.length && (
        <View style={[t.card, t.center, { paddingVertical: 32, paddingHorizontal: 20 }]}>
          <View style={[t.icon, { width: 52, height: 52, borderRadius: 26 }]}>
            <ReceiptIndianRupee size={26} color={colors.link} />
          </View>
          <Text style={[t.title, { textAlign: 'center' }]}>
            {query ? 'No payments match your search' : 'No verified payments yet'}
          </Text>
          <Text style={[t.muted, { textAlign: 'center' }]}>
            Your confirmed payments and official receipts will appear here.
          </Text>
          {!query && currentBookingId && (
            <Button
              secondary
              onPress={() => nav.navigate('Stay', { bookingId: currentBookingId, view: 'Agreement' })}
            >
              View Joining Agreement
            </Button>
          )}
        </View>
      )}
      {payments.map((pay) => (
        <View style={t.card} key={pay.id}>
          <View style={[t.row, { flexWrap: 'wrap' }]}>
            <Text style={t.title}>{money(pay.amount)}</Text>
            <Badge tone={pay.status === 'COMPLETED' ? 'good' : 'info'}>
              {pay.status.replace(/_/g, ' ')}
            </Badge>
          </View>
          <Text style={t.muted}>
            {date(pay.paidAt)} · {pay.paymentMethod.replace(/_/g, ' ')}
          </Text>
          <Text selectable style={t.mono}>
            {pay.referenceNumber}
          </Text>
          {pay.notes && <Text style={t.body}>{pay.notes}</Text>}
          {pay.status === 'COMPLETED' && (
            <>
              <View style={[t.row, { flexWrap: 'wrap' }]}>
                {action('view-receipt-' + pay.id, 'View Receipt', async () => {
                  await fetchPaymentReceipt(pay.id);
                })}
                {action('download-receipt-' + pay.id, 'Share Receipt', () => share(pay.id))}
              </View>
              <View style={[t.row, { flexWrap: 'wrap' }]}>
                {(['VIEW', 'DOWNLOAD'] as const).map((a) =>
                  action(
                    'history-payment-' + a.toLowerCase() + '-invoice-' + pay.id,
                    a === 'VIEW' ? 'View Invoice' : 'Download Invoice',
                    async () =>
                      formatPdfActionFeedback(
                        'invoice',
                        await downloadAndReportInvoicePdf(
                          pay.invoiceId,
                          pay.referenceNumber || pay.invoiceId,
                          { paymentId: pay.id, inline: a === 'VIEW', action: a }
                        )
                      )
                  )
                )}
              </View>
              <View style={[t.row, { flexWrap: 'wrap' }]}>
                {(['DOWNLOAD', 'SHARE', 'PRINT'] as const).map((a) =>
                  action(a.toLowerCase() + '-receipt-pdf-' + pay.id, labels[a], async () =>
                    formatPdfActionFeedback(
                      'receipt',
                      await downloadAndReportReceiptPdf({
                        paymentId: pay.id,
                        receiptNumber: pay.referenceNumber || pay.id,
                        action: a,
                      })
                    )
                  )
                )}
              </View>
            </>
          )}
        </View>
      ))}
      {paymentsMeta.hasNext && (
        <Button
          secondary
          onPress={() =>
            run('more', () =>
              fetchPayments({
                page: paymentsMeta.page + 1,
                append: true,
                search: query || undefined,
              })
            )
          }
        >
          Load More Payments
        </Button>
      )}
      {!query && paymentSubmissions.length > 0 && <Text style={t.title}>Payment Verification</Text>}
      {!query &&
        paymentSubmissions.map((s) => (
          <View style={t.card} key={s.id}>
            <View style={[t.row, { flexWrap: 'wrap' }]}>
              <Text style={t.value}>{s.invoiceNumber}</Text>
              <Badge
                tone={s.status === 'CONFIRMED' ? 'good' : s.status === 'REJECTED' ? 'bad' : 'wait'}
              >
                {s.status.replace(/_/g, ' ')}
              </Badge>
            </View>
            <Pair label={date(s.submittedAt)}>{money(s.amount)}</Pair>
            <Text style={t.mono}>UTR {s.utrReference}</Text>
            {s.rejectionReason && <Text style={t.body}>{s.rejectionReason}</Text>}
            {s.status === 'CONFIRMED' && (
              <>
                <View style={[t.row, { flexWrap: 'wrap' }]}>
                  {(['VIEW', 'DOWNLOAD'] as const).map((a) =>
                    action(
                      'history-submission-' +
                        (a === 'VIEW' ? 'view-invoice' : 'invoice-pdf') +
                        '-' +
                        s.id,
                      a === 'VIEW' ? 'View Invoice' : 'Download Invoice',
                      async () =>
                        formatPdfActionFeedback(
                          'invoice',
                          await downloadAndReportInvoicePdf(s.invoiceId, s.invoiceNumber, {
                            submissionId: s.id,
                            inline: a === 'VIEW',
                            action: a,
                          })
                        )
                    )
                  )}
                </View>
                {action('history-submission-pdf-' + s.id, 'Download Receipt', async () =>
                  formatPdfActionFeedback(
                    'receipt',
                    await downloadAndReportReceiptPdf({
                      submissionId: s.id,
                      receiptNumber: s.receiptNumber || s.invoiceNumber,
                    })
                  )
                )}
              </>
            )}
          </View>
        ))}
      {!query && paymentDocuments.length > 0 && <Text style={t.title}>Official Documents</Text>}
      {!query &&
        paymentDocuments.map((doc) => (
          <View key={doc.id} style={t.card}>
            <Pair label={doc.documentType === 'INVOICE_PDF' ? 'Invoice' : 'Receipt'}>
              {doc.documentNumber}
            </Pair>
            <View style={[t.row, { flexWrap: 'wrap' }]}>
              {(['VIEW', 'DOWNLOAD', 'SHARE', 'PRINT'] as const).map((a) =>
                action('history-doc-' + a.toLowerCase() + '-' + doc.id, labels[a], async () =>
                  formatPdfActionFeedback(
                    doc.documentType === 'INVOICE_PDF' ? 'invoice' : 'receipt',
                    await downloadAndReportPaymentDocument(doc, { inline: a === 'VIEW', action: a })
                  )
                )
              )}
            </View>
          </View>
        ))}
      {receipt && (
        <Sheet
          title="Payment Receipt"
          close={clearActiveReceipt}
          footer={
            <Button
              disabled={busy === 'share'}
              onPress={() => run('share', () => share(receipt.paymentId))}
            >
              Share / Save Receipt
            </Button>
          }
        >
          <View style={t.card}>
            <View style={[t.row, { flexWrap: 'wrap' }]}>
              <ReceiptHeading title="GrihaSutra Payment Receipt" />
              <Badge tone={receipt.status === 'COMPLETED' ? 'good' : 'info'}>
                {receipt.status === 'COMPLETED' ? 'Verified' : receipt.status}
              </Badge>
            </View>
            <Text selectable style={t.mono}>
              {receipt.receiptNumber}
            </Text>
            <View style={t.line} />
            <Pair label="Property">{receipt.propertyName}</Pair>
            <Pair label="Tenant">{receipt.residentName}</Pair>
            <Pair label="Room & Bed">
              Room {receipt.roomNumber} · Bed {receipt.bedNumber}
            </Pair>
            <Pair label="Owner">{receipt.ownerBusinessName}</Pair>
            <Pair label="Invoice">{receipt.invoiceNumber}</Pair>
            <Pair label="Billing Period">{date(receipt.billingMonth)}</Pair>
            <View style={t.line} />
            <Text style={t.muted}>Amount Received</Text>
            <Text style={[t.heading, { color: colors.link }]}>{money(receipt.amount)}</Text>
            <Pair label="Payment Date">{date(receipt.paidAt)}</Pair>
            <Pair label="Payment Method">{receipt.paymentMethod.replace(/_/g, ' ')}</Pair>
            <Pair label="Transaction Reference">{receipt.referenceNumber}</Pair>
          </View>
          {!!feedback && <Text style={t.body}>{feedback}</Text>}
        </Sheet>
      )}
    </Page>
  );
}
const labels: Record<PdfAction, string> = {
  VIEW: 'View PDF',
  DOWNLOAD: 'Download PDF',
  SHARE: 'Share PDF',
  PRINT: 'Print PDF',
};
