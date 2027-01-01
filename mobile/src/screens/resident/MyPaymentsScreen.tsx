import ShieldCheck from 'lucide-react-native/icons/shield-check';
import TriangleAlert from 'lucide-react-native/icons/triangle-alert';
import Hourglass from 'lucide-react-native/icons/hourglass';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Landmark from 'lucide-react-native/icons/landmark';
import Smartphone from 'lucide-react-native/icons/smartphone';
import Wallet from 'lucide-react-native/icons/wallet';
import React, { useState, useEffect } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';
import { usePortalData } from '../../context/PortalDataContext';
import { InvoiceItem, PaymentSubmissionItem, ResidentCheckoutDetails } from '../../types/domain';
import {
  formatBillingPeriod,
  formatDateShort as date,
  getResidentRentStatusLabel,
} from '../../utils/displayFormatters';
import {
  downloadAndReportInvoicePdf,
  downloadAndReportReceiptPdf,
  formatPdfActionFeedback,
  PdfAction,
} from '../../utils/pdfDownloader';
import { QrCodeMatrix } from '../../components/QrCodeMatrix';
import {
  Badge,
  Button,
  Choices,
  Field,
  InfoBox,
  Item,
  Link,
  Page,
  Pair,
  Sheet,
  colors,
  money,
  t,
  useTenantNav,
  useCompactLayout,
} from './TenantUI';

const methods = { UPI_INTENT: 'UPI App', UPI_QR: 'UPI QR', NEFT: 'NEFT', IMPS: 'IMPS' };
type Method = keyof typeof methods;
export function DirectCheckout({ invoice, close }: { invoice: InvoiceItem; close: () => void }) {
  const {
    loadResidentCheckoutDetails,
    submitDirectPayment,
    mutating,
    paymentSubmissions,
    refreshAll,
    error,
  } = usePortalData();
  const [method, setMethod] = useState<Method>('UPI_INTENT');
  const [data, setData] = useState<ResidentCheckoutDetails>();
  const [retry, setRetry] = useState(0);
  const [utr, setUtr] = useState('');
  const [amount, setAmount] = useState('');
  const [payer, setPayer] = useState('');
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState<PaymentSubmissionItem>();
  const [issue, setIssue] = useState('');
  const [hint, setHint] = useState('');
  const result = paymentSubmissions.find((s) => s.id === submitted?.id) ?? submitted;
  useEffect(() => {
    let current = true;
    setIssue('');
    loadResidentCheckoutDetails(invoice.id)
      .then((item) => {
        if (!current) return;
        if (
          item.invoiceId !== invoice.id ||
          item.outstandingAmountPaise <= 0 ||
          item.status === 'CANCELLED' ||
          item.status === 'PAID'
        ) {
          setIssue('This invoice is no longer payable.');
          return;
        }
        setData(item);
        setAmount(String(item.outstandingAmount));
      })
      .catch(() => {
        if (current) setIssue('Could not load payment details.');
      });
    return () => {
      current = false;
    };
  }, [invoice.id, loadResidentCheckoutDetails, retry]);
  const link = data?.upiDeepLink?.startsWith('upi://pay?') ? data.upiDeepLink : null;
  const bank = method === 'NEFT' || method === 'IMPS';
  async function launch() {
    if (!link) return;
    try {
      await Linking.openURL(link);
      setHint('If debited, submit your UTR. Returning from a UPI app does not confirm payment.');
    } catch {
      setIssue('Unable to open a UPI app. Try the QR code on another device.');
    }
  }
  async function submit() {
    if (!data || mutating || result) return;
    const ref = utr.trim();
    if (!/^[A-Za-z0-9-]{6,64}$/.test(ref)) {
      setIssue('Enter a valid transaction reference with 6 to 64 letters, digits or hyphens.');
      return;
    }
    const [whole, decimal = ''] = amount.split('.');
    const paise = Number(whole + decimal.padEnd(2, '0'));
    if (
      !/^\d+(\.\d{1,2})?$/.test(amount) ||
      !Number.isSafeInteger(paise) ||
      paise < 100 ||
      paise > data.outstandingAmountPaise
    ) {
      setIssue('Enter the amount transferred, up to the outstanding balance.');
      return;
    }
    try {
      setIssue('');
      const item = await submitDirectPayment({
        invoiceId: invoice.id,
        paymentMethod: !bank && !link ? 'UPI_MANUAL' : method,
        amount: Number(amount),
        intentReference:
          !bank && paise === data.outstandingAmountPaise
            ? (data.intentReference ?? undefined)
            : undefined,
        utrReference: ref,
        idempotencyKey: 'direct-' + invoice.id + '-' + ref.toUpperCase(),
        notes: notes.trim() || undefined,
        ...(bank
          ? { bankName: payer.trim() || undefined }
          : { payerUpiId: payer.trim() || undefined }),
      });
      setSubmitted(item);
    } catch (e) {
      setIssue(
        e instanceof Error
          ? e.message
          : 'Unable to submit this reference. Check payment history before retrying.'
      );
    }
  }
  return (
    <Sheet title={result ? 'Payment Verification' : 'Payment Method'} close={close}>
      {result ? (
        <>
          <SubmissionDetails sub={result} />
          <Button onPress={refreshAll}>Refresh Verification Status</Button>
          {error && <Text style={t.body}>{error}</Text>}
        </>
      ) : data ? (
        <>
          <View style={t.card}>
            <Text style={t.muted}>Total Payable</Text>
            <Text style={[t.amount, { color: colors.link }]}>{money(data.outstandingAmount)}</Text>
            <Pair label={data.propertyName}>{data.invoiceNumber}</Pair>
            {data.items.map((item) => (
              <Pair key={item.id} label={item.description}>
                {money(item.amount)}
              </Pair>
            ))}
          </View>
          <View style={t.card}>
            <View style={[t.row, { justifyContent: 'flex-start' }]}>
              {bank ? <Landmark color={colors.link} size={20} /> : <Smartphone color={colors.link} size={20} />}
              <Text style={t.title}>{bank ? 'Bank Transfer (IMPS / NEFT)' : 'Owner UPI Transfer'}</Text>
            </View>
            <Choices
              options={Object.keys(methods) as Method[]}
              value={method}
              onChange={(v) => {
                setMethod(v);
                setIssue('');
                setHint('');
                setPayer('');
              }}
              label={(v) => methods[v]}
            />
            {bank ? (
              <>
                <Pair label="Account Name">{data.bankAccountHolder}</Pair>
                <Pair label="Bank">{data.bankName}</Pair>
                <Pair label="Account No">
                  {data.bankAccountNumber && data.bankAccountNumber.length > 4
                    ? '•••• ' + data.bankAccountNumber.slice(-4)
                    : 'Not shared'}
                </Pair>
                <Pair label="IFSC">{data.bankIfscCode}</Pair>
                <Text style={t.muted}>
                  Submit a reference only for a transfer already made to your owner.
                </Text>
              </>
            ) : link && data.ownerUpiId ? (
              <>
                <Text style={t.muted}>{data.ownerUpiPayeeName}</Text>
                <Text selectable style={t.mono}>
                  UPI ID: {data.ownerUpiId}
                </Text>
                {method === 'UPI_QR' ? (
                  <QrCodeMatrix value={link} />
                ) : (
                  <Button testID="launch-upi-intent-button" onPress={launch}>
                    Open UPI App
                  </Button>
                )}
              </>
            ) : (
              <Text style={t.muted}>
                UPI transfer unavailable. A verified beneficiary is required. Only submit a
                reference if you already paid your owner directly.
              </Text>
            )}
            {hint && <Text style={t.muted}>{hint}</Text>}
            <Text style={t.small}>Card payments unavailable</Text>
          </View>
          <View style={t.card}>
            <Text style={t.title}>Submit Payment Reference</Text>
            <Field
              label="UTR / Transaction Reference Number"
              testID="utr-reference-input"
              value={utr}
              onChangeText={setUtr}
              maxLength={64}
              autoCorrect={false}
            />
            <Field
              label="Amount transferred (₹)"
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
            />
            <Field
              label={bank ? 'Bank name (optional)' : 'Payer UPI ID (optional)'}
              value={payer}
              onChangeText={setPayer}
              autoCapitalize="none"
              maxLength={120}
            />
            <Field label="Notes (optional)" value={notes} onChangeText={setNotes} maxLength={500} />
            <Text style={t.small}>{data.verificationNotice}</Text>
            {issue && (
              <Text accessibilityRole="alert" style={[t.body, { color: colors.negative }]}>
                {issue}
              </Text>
            )}
            <Button testID="submit-utr-payment-button" disabled={mutating} onPress={submit}>
              Submit for Verification
            </Button>
          </View>
        </>
      ) : issue ? (
        <>
          <Text style={t.body}>{issue}</Text>
          <Button onPress={() => setRetry((n) => n + 1)}>Retry</Button>
        </>
      ) : (
        <ActivityIndicator accessibilityLabel="Loading payment methods" color={colors.primary} />
      )}
    </Sheet>
  );
}
function SubmissionDetails({ sub }: { sub: PaymentSubmissionItem }) {
  const pending = sub.status === 'PENDING_VERIFICATION';
  const verified = sub.status === 'CONFIRMED';
  const Icon = verified ? CircleCheck : pending ? Hourglass : TriangleAlert;
  return (
    <View style={t.card}>
      <View style={[t.icon, { alignSelf: 'center', backgroundColor: verified ? '#ECFDF5' : pending ? '#FFFBEB' : '#FEF2F2' }]}>
        <Icon color={verified ? colors.success : pending ? colors.warning : colors.negative} />
      </View>
      <Text style={[t.heading, { textAlign: 'center' }]}>
        {verified
          ? 'Payment Successful'
          : pending
            ? 'Payment Submitted / Awaiting Verification'
            : 'Payment Not Verified'}
      </Text>
      <Text style={[t.amount, { textAlign: 'center' }]}>{money(sub.amount)}</Text>
      <Pair label="Method">{sub.paymentMethod.replace(/_/g, ' ')}</Pair>
      <Pair label="UTR Reference">{sub.utrReference}</Pair>
      <Pair label="Submitted on">{date(sub.submittedAt)}</Pair>
      {verified ? (
        <>
          <Pair label="Payment Date">{date(sub.paymentDate)}</Pair>
          <Pair label="Receipt">{sub.receiptNumber}</Pair>
          <PdfLinks
            invoiceId={sub.invoiceId}
            invoiceNumber={sub.invoiceNumber}
            submission={sub}
            summary
          />
        </>
      ) : (
        <Text style={t.muted}>
          {pending
            ? 'Awaiting owner confirmation. Do not pay again while this transfer is under review.'
            : (sub.rejectionReason ?? '') +
              ' If debited, contact your property owner before retrying.'}
        </Text>
      )}
    </View>
  );
}
function PdfLinks({
  invoiceId,
  invoiceNumber,
  submission,
  paymentId,
  summary = false,
}: {
  invoiceId: string;
  invoiceNumber: string;
  submission?: PaymentSubmissionItem;
  paymentId?: string;
  summary?: boolean;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  async function pdf(kind: 'invoice' | 'receipt', action: PdfAction) {
    setBusy((b) => ({ ...b, [kind]: true }));
    try {
      const options = { action, inline: action === 'VIEW' };
      const result =
        kind === 'invoice'
          ? await downloadAndReportInvoicePdf(invoiceId, invoiceNumber, {
              ...options,
              submissionId: summary ? submission?.id : undefined,
            })
          : await downloadAndReportReceiptPdf({
              ...options,
              paymentId,
              submissionId: submission?.id,
              receiptNumber: submission?.receiptNumber || invoiceNumber,
            });
      setNote(formatPdfActionFeedback(kind, result));
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Unable to open document.');
    } finally {
      setBusy((b) => ({ ...b, [kind]: false }));
    }
  }
  return (
    <>
      {(['invoice', 'receipt'] as const).map((kind) =>
        kind === 'invoice' || submission || paymentId ? (
          <View key={kind} style={[t.row, { flexWrap: 'wrap' }]}>
            <Text style={t.value}>{kind === 'invoice' ? 'Invoice' : 'Receipt'}</Text>
            {(['View', 'Download', 'Share', 'Print'] as const).map((label) => (
              <Link
                key={label}
                disabled={busy[kind]}
                testID={
                  (summary ? 'summary-' : '') +
                  label.toLowerCase() +
                  '-' +
                  kind +
                  '-pdf-' +
                  (summary ? 'button' : invoiceId)
                }
                onPress={() => pdf(kind, label.toUpperCase() as PdfAction)}
              >
                {label}
              </Link>
            ))}
          </View>
        ) : null
      )}
      {note && <Text style={t.small}>{note}</Text>}
    </>
  );
}
const filters = ['All', 'Paid', 'Pending', 'Overdue'] as const;
export function MyPaymentsScreen() {
  const {
    invoices,
    payableInvoices,
    invoicesMeta,
    fetchInvoices,
    payments,
    paymentSubmissions,
    residentDashboard,
    assignedRoom: r,
    refreshAll,
  } = usePortalData();
  const nav = useTenantNav();
  const compact = useCompactLayout();
  const [checkout, setCheckout] = useState<InvoiceItem>();
  const [show, setShow] = useState<PaymentSubmissionItem>();
  const [details, setDetails] = useState<InvoiceItem>();
  const [filter, setFilter] = useState<(typeof filters)[number]>('All');
  const pending = (i: InvoiceItem) =>
    paymentSubmissions.find((s) => s.invoiceId === i.id && s.status === 'PENDING_VERIFICATION');
  const payable = (i: InvoiceItem) =>
    ['ISSUED', 'OVERDUE', 'PARTIALLY_PAID'].includes(i.status) && i.balanceDue > 0;
  const current = payableInvoices.find(payable) ?? invoices.find(payable);
  const currentPending = current ? pending(current) : undefined;
  const detailsPending = details ? pending(details) : undefined;
  const last = payments.find((p) => p.status === 'COMPLETED');
  const list = invoices.filter(
    (i) =>
      filter === 'All' ||
      (filter === 'Pending'
        ? payable(i) && i.status !== 'OVERDUE'
        : i.status === filter.toUpperCase())
  );
  const history = () => nav.navigate('PaymentHistory');
  return (
    <Page>
      <View>
        <Text style={t.heading}>Payments</Text>
        <Text style={t.muted}>Monthly rent, receipts & security deposit</Text>
      </View>
      {current ? (
        <View style={t.card}>
          <View style={t.row}>
            <Text style={t.muted}>Current Month Rent</Text>
            <Badge
              tone={currentPending ? 'wait' : current.status === 'OVERDUE' ? 'bad' : 'wait'}
              testID="rent-payment-status-label"
            >
              {currentPending ? 'Verification Pending' : getResidentRentStatusLabel(current)}
            </Badge>
          </View>
          <Text testID="summary-billing-period" style={t.subheading}>
            {formatBillingPeriod(current)}
          </Text>
          <Text style={[t.amount, current.status === 'OVERDUE' && !currentPending && { color: colors.negative }]}>{money(current.balanceDue)}</Text>
          <Text style={t.muted}>
            {currentPending && current.status === 'OVERDUE'
              ? `Was due on ${date(current.dueDate)} · Payment under review`
              : `Next due date: ${date(current.dueDate)}`}
          </Text>
          <View style={compact ? t.list : t.row}>
            <View style={!compact && t.col}>
              {currentPending ? (
                <Button onPress={() => setShow(currentPending)}>View Verification Status</Button>
              ) : (
                <Button testID="pay-rent-button" onPress={() => setCheckout(current)}>
                  Pay Rent
                </Button>
              )}
            </View>
            <View style={!compact && t.col}>
              <Button secondary onPress={() => setDetails(current)}>Rent Details</Button>
            </View>
          </View>
        </View>
      ) : (
        <View style={t.card}>
          <Text style={t.title}>
            {invoices.length ? 'No payable invoices' : 'No monthly rent bills yet'}
          </Text>
          <Text style={t.muted}>
            Your monthly rent invoices and verified receipts will appear here.
          </Text>
        </View>
      )}
      <View style={{ flexDirection: compact ? 'column' : 'row', alignItems: 'stretch', gap: 12 }}>
        <View style={[t.card, !compact && { flex: 1 }, { justifyContent: 'space-between', gap: 8 }]}>
          <View style={{ gap: 6, alignItems: 'flex-start' }}>
            <View style={[t.icon, { width: 32, height: 32, borderRadius: 10 }]}>
              <Wallet color={colors.primary} size={16} />
            </View>
            <Text style={t.small}>Outstanding Rent</Text>
          </View>
          <Text style={[t.subheading, { fontVariant: ['tabular-nums'] }]}>
            {money(residentDashboard?.outstandingBalance)}
          </Text>
          <View style={{ minHeight: 48, justifyContent: 'center' }}>
            <Text style={t.small}>
              {current ? formatBillingPeriod(current) : 'Current billing'}
            </Text>
          </View>
        </View>
        {r && <PressDeposit compact={compact} />}
      </View>
      {last && (
        <View style={t.card}>
          <Pair label={'Last Payment · ' + date(last.paidAt)}>{money(last.amount)}</Pair>
          <Link onPress={history}>Receipt</Link>
        </View>
      )}
      <Text style={t.subheading}>Records &amp; Receipts</Text>
      <View style={t.card}>
        <Item onPress={history}>Payment History</Item>
      </View>
      <Choices options={filters} value={filter} onChange={setFilter} />
      {list.map((i) => {
        const sub = paymentSubmissions.find(
          (s) => s.invoiceId === i.id && s.status === 'CONFIRMED'
        );
        const payment = payments.find((p) => p.invoiceId === i.id && p.status === 'COMPLETED');
        const itemPending = pending(i);
        return (
          <View key={i.id} style={t.card}>
            <View style={compact ? [t.list, { alignItems: 'flex-start' }] : t.row}>
              <Text style={t.title}>{i.invoiceNumber}</Text>
              <Badge tone={itemPending ? 'wait' : i.status === 'PAID' ? 'good' : i.status === 'OVERDUE' ? 'bad' : 'wait'}>
                {itemPending ? 'Verification Pending' : i.status.replace(/_/g, ' ')}
              </Badge>
            </View>
            <Pair label={formatBillingPeriod(i)}>{money(i.balanceDue)}</Pair>
            <Text style={t.value}>Total: {money(i.totalAmount)}</Text>
            <Link onPress={() => setDetails(i)}>View Details</Link>
            {i.status === 'PAID' && (
              <PdfLinks
                invoiceId={i.id}
                invoiceNumber={i.invoiceNumber}
                paymentId={payment?.id}
                submission={sub}
              />
            )}
            {paymentSubmissions
              .filter((s) => s.invoiceId === i.id)
              .map((s) => (
                <Link
                  key={s.id}
                  testID={'view-verified-summary-' + s.id}
                  onPress={() => setShow(s)}
                >
                  {s.status === 'CONFIRMED'
                    ? 'View Verified Summary'
                    : s.status === 'REJECTED'
                      ? 'Payment Not Verified'
                      : 'Verification Pending'}
                </Link>
              ))}
            {payable(i) && !itemPending && (
              <Button testID={'pay-invoice-' + i.id} onPress={() => setCheckout(i)}>
                Pay {money(i.balanceDue)}
              </Button>
            )}
          </View>
        );
      })}
      {invoicesMeta.hasNext && (
        <Button
          secondary
          onPress={() => fetchInvoices({ append: true, page: invoicesMeta.page + 1 })}
        >
          Load more
        </Button>
      )}
      {details && (
        <Sheet
          title="Current Rent Details"
          close={() => setDetails(undefined)}
          footer={
            payable(details) && !detailsPending ? (
              <Button
                icon={<Wallet size={18} color="#fff" />}
                onPress={() => {
                  setDetails(undefined);
                  setCheckout(details);
                }}
              >
                Pay Rent · {money(details.balanceDue)}
              </Button>
            ) : undefined
          }
        >
          <View style={t.card}>
            <View style={t.row}>
              <View style={t.col}>
                <Text style={t.small}>Billing Month</Text>
                <Text style={t.title}>{formatBillingPeriod(details)}</Text>
              </View>
              <Badge tone={detailsPending ? 'wait' : details.status === 'OVERDUE' ? 'bad' : details.status === 'PAID' ? 'good' : 'wait'}>
                {detailsPending ? 'Verification Pending' : getResidentRentStatusLabel(details)}
              </Badge>
            </View>
            <Text style={[t.amount, details.status === 'OVERDUE' && !detailsPending && { color: colors.negative }]}>
              {money(details.balanceDue)}
            </Text>
            <View style={t.line} />
            <Pair label="Due Date">{date(details.dueDate)}</Pair>
            <View style={t.line} />
            <Pair label="Base Rent">{money(details.baseRent)}</Pair>
            <Pair label="Utility Charges">{money(details.utilityCharges)}</Pair>
            <Pair label="Late Fee">{money(details.penaltyFee)}</Pair>
            <View style={t.line} />
            <Pair label="Total">{money(details.totalAmount)}</Pair>
            <Pair label="Paid">{money(details.paidAmount)}</Pair>
            <Pair label="Balance Due">{money(details.balanceDue)}</Pair>
          </View>
          <InfoBox>
            Monthly rent bills cover accommodation rent only. Your security deposit is tracked separately and is never charged again with monthly rent.
          </InfoBox>
        </Sheet>
      )}
      {checkout && <DirectCheckout invoice={checkout} close={() => setCheckout(undefined)} />}
      {show && (
        <Sheet
          title="Payment Details"
          close={() => setShow(undefined)}
          footer={
            <Button secondary onPress={refreshAll}>
              Refresh Verification Status
            </Button>
          }
        >
          <SubmissionDetails sub={paymentSubmissions.find((s) => s.id === show.id) ?? show} />
        </Sheet>
      )}
    </Page>
  );
}
function PressDeposit({ compact }: { compact: boolean }) {
  const { assignedRoom: r } = usePortalData();
  const nav = useTenantNav();
  return r ? (
    <View style={[t.card, !compact && { flex: 1 }, { justifyContent: 'space-between', gap: 8 }]}>
      <View style={{ gap: 6, alignItems: 'flex-start' }}>
        <View style={[t.icon, { width: 32, height: 32, borderRadius: 10, backgroundColor: '#ECFDF5' }]}>
          <ShieldCheck color={colors.success} size={16} />
        </View>
        <Text style={t.small}>Security Deposit</Text>
      </View>
      <Text style={[t.subheading, { color: colors.success, fontVariant: ['tabular-nums'] }]}>
        {money(r.securityDepositAmount)}
      </Text>
      <View style={{ alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center' }}>
        <Link onPress={() => nav.navigate('Stay', { bookingId: r.bookingId, view: 'Deposit' })}>
          Deposit Details
        </Link>
      </View>
    </View>
  ) : null;
}
