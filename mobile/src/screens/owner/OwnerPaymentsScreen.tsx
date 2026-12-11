import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import type { OwnerTabParamList } from '../../navigation/OwnerNavigator';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { FilterChips } from '../../components/FilterChips';
import { LoadingView } from '../../components/LoadingView';
import { SectionHeader } from '../../components/SectionHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { usePortalData } from '../../context/PortalDataContext';
import { COLORS } from '../../theme/colors';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { PaymentMethod, PaymentSubmissionStatus } from '../../types/domain';
import { formatDateShort, formatINR } from '../../utils/displayFormatters';
import {
  downloadAndReportInvoicePdf,
  downloadAndReportReceiptPdf,
  formatPdfActionFeedback,
  PdfAction,
} from '../../utils/pdfDownloader';

export const OwnerPaymentsScreen: React.FC = () => {
  const navigation = useNavigation<BottomTabNavigationProp<OwnerTabParamList>>();
  const {
    invoices,
    payments,
    paymentsMeta,
    paymentSubmissions,
    gatewayOrders,
    rentLedger,
    loading,
    dashboardStats,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
    fetchPayments,
    recordPayment,
    confirmPaymentSubmission,
    rejectPaymentSubmission,
    fetchRentLedger,
    initiateGatewayRefund,
    reconcileGatewayOrders,
  } = usePortalData();

  const [showRecordForm, setShowRecordForm] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  // Verification remarks & rejection reasons mapped by submissionId
  const [submissionRemarks, setSubmissionRemarks] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyReceiptId, setBusyReceiptId] = useState<string | null>(null);
  const [refundingOrderId, setRefundingOrderId] = useState<string | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');

  // Rent payment ledger filters
  const [ledgerFloor, setLedgerFloor] = useState('');
  const [ledgerRoom, setLedgerRoom] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerMonth, setLedgerMonth] = useState('');
  const [ledgerStatus, setLedgerStatus] = useState<'ALL' | PaymentSubmissionStatus>('ALL');

  const openInvoices = invoices.filter((i) => i.status !== 'PAID' && i.status !== 'CANCELLED');

  const pendingSubmissions = useMemo(
    () => paymentSubmissions.filter((s) => s.status === 'PENDING_VERIFICATION'),
    [paymentSubmissions]
  );

  const handleRecordPayment = async () => {
    const invId = selectedInvoiceId || openInvoices[0]?.id;
    if (!invId || !amount.trim()) {
      setFeedback('Select an open invoice and enter payment amount.');
      return;
    }
    await recordPayment({
      invoiceId: invId,
      paymentMethod: method,
      amount: Number(amount),
      referenceNumber: reference.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    setShowRecordForm(false);
    setAmount('');
    setReference('');
    setNotes('');
    setFeedback('Cash / desk payment recorded and invoice balance updated.');
  };

  const handleConfirmSubmission = async (submissionId: string) => {
    const remark = (submissionRemarks[submissionId] || '').trim() || 'Verified against owner bank statement';
    const confirmed = await confirmPaymentSubmission(submissionId, remark);
    setFeedback(
      `Payment ${confirmed.utrReference} confirmed (${formatINR(confirmed.amount)}). Official receipt ${confirmed.receiptNumber || ''} issued.`
    );
  };

  const handleRejectSubmission = async (submissionId: string) => {
    const reason = (submissionRemarks[submissionId] || '').trim();
    if (reason.length < 3) {
      setFeedback('Enter a rejection reason in the remark box before rejecting a payment submission.');
      return;
    }
    const rejected = await rejectPaymentSubmission(submissionId, reason);
    setFeedback(
      `Submission ${rejected.utrReference} marked REJECTED. Invoice remains unpaid and resident was notified.`
    );
  };

  const handleApplyLedgerFilters = async () => {
    const floorNum = ledgerFloor.trim() ? Number(ledgerFloor.trim()) : undefined;
    await fetchRentLedger({
      floorNumber: Number.isFinite(floorNum) ? floorNum : undefined,
      roomNumber: ledgerRoom.trim() || undefined,
      search: ledgerSearch.trim() || undefined,
      billingMonth: ledgerMonth.trim() || undefined,
      status: ledgerStatus === 'ALL' ? undefined : ledgerStatus,
    });
  };

  const handleDownloadLedgerPdf = async (submissionId: string, receiptNumber?: string | null) => {
    setBusyReceiptId(submissionId);
    try {
      const res = await downloadAndReportReceiptPdf({
        submissionId,
        receiptNumber: receiptNumber || submissionId,
        action: 'DOWNLOAD',
      });
      setFeedback(formatPdfActionFeedback('receipt', res));
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to download receipt PDF.');
    } finally {
      setBusyReceiptId(null);
    }
  };

  const handleGatewayOrderPdfAction = async (
    kind: 'INVOICE' | 'RECEIPT',
    action: PdfAction,
    ord: { id: string; invoiceId: string; invoiceNumber: string; receiptNumber?: string | null; merchantTxnId: string }
  ) => {
    const busyKey = `${ord.id}-${kind}-${action}`;
    setBusyReceiptId(busyKey);
    try {
      const res =
        kind === 'INVOICE'
          ? await downloadAndReportInvoicePdf(ord.invoiceId, ord.invoiceNumber, {
              gatewayOrderId: ord.id,
              inline: action === 'VIEW',
              action,
            })
          : await downloadAndReportReceiptPdf({
              gatewayOrderId: ord.id,
              receiptNumber: ord.receiptNumber || ord.merchantTxnId,
              inline: action === 'VIEW',
              action,
            });
      setFeedback(formatPdfActionFeedback(kind === 'INVOICE' ? 'invoice' : 'receipt', res));
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to process payment PDF.');
    } finally {
      setBusyReceiptId(null);
    }
  };

  const handleReconcileGateway = async () => {
    const synced = await reconcileGatewayOrders();
    setFeedback(`Gateway reconciliation complete (${synced.length} Easebuzz orders synced).`);
  };

  const handleConfirmRefund = async (orderId: string) => {
    if (refundReason.trim().length < 3) {
      setFeedback('Enter a refund reason (at least 3 characters).');
      return;
    }
    const amtNum = refundAmount.trim() ? Number(refundAmount.trim()) : undefined;
    if (amtNum !== undefined && (!Number.isFinite(amtNum) || amtNum <= 0)) {
      setFeedback('Enter a valid positive refund amount.');
      return;
    }
    const res = await initiateGatewayRefund(orderId, {
      amount: amtNum,
      reason: refundReason.trim(),
    });
    setRefundingOrderId(null);
    setRefundAmount('');
    setRefundReason('');
    setFeedback(`Refund ${res.merchantRefundId} (${formatINR(res.amount)}) status: ${res.status}.`);
  };

  if (loading && payments.length === 0 && paymentSubmissions.length === 0) {
    return <LoadingView message="Loading payments and bank verification queue..." />;
  }

  return (
    <AppScreen refreshing={refreshing} onRefresh={refreshAll}>
      <SectionHeader title="Payments" actionLabel="Rent & dues"
        onActionPress={() => navigation.navigate('RentManagement')} />
      {dashboardStats ? (
        <AppCard style={{ gap: 8 }}>
          <Text style={TYPOGRAPHY.h3}>Rent summary</Text>
          <Text style={TYPOGRAPHY.body}>Collected this month  {formatINR(dashboardStats.collectedThisMonth)}</Text>
          <Text style={TYPOGRAPHY.body}>Outstanding  {formatINR(dashboardStats.pendingRentTotal)}</Text>
        </AppCard>
      ) : null}
      <SectionHeader
        title="Pending Bank Verification Queue"
        actionLabel={pendingSubmissions.length > 0 ? `${pendingSubmissions.length} Pending` : undefined}
      />

      {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}
      {feedback ? (
        <AppCard highlighted>
          <Text style={TYPOGRAPHY.bodyMedium}>{feedback}</Text>
        </AppCard>
      ) : null}

      <SectionHeader
        title="Gateway Payments & Settlements (Easebuzz)"
        actionLabel="Sync & Reconcile"
        onActionPress={handleReconcileGateway}
      />
      <Text style={TYPOGRAPHY.caption}>Reconciliation covers all your properties.</Text>

      {gatewayOrders.length === 0 ? (
        <EmptyState
          iconName="card-outline"
          title="No Easebuzz Gateway Payments Yet"
          message="Resident UPI, Card, and Net Banking rent payments verified by Easebuzz appear here automatically without manual approval."
        />
      ) : (
        gatewayOrders.map((ord) => {
          const isReceived = ord.status === 'SUCCESS';
          const canRefund = ord.status === 'SUCCESS' || ord.status === 'PARTIALLY_REFUNDED';
          const refundable = Math.max(0, ord.amount - (ord.refundedAmount ?? 0));
          return (
            <AppCard key={ord.id} highlighted={isReceived} style={styles.card}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={TYPOGRAPHY.h3}>
                    {ord.residentName} • {formatINR(ord.amount)}
                  </Text>
                  <Text style={TYPOGRAPHY.caption}>
                    {ord.propertyName} | Room {ord.roomNumber} ({ord.bedCode})
                    {ord.residentPhone ? ` | ${ord.residentPhone}` : ''}
                  </Text>
                </View>
                <StatusBadge
                  label={isReceived ? 'RECEIVED' : ord.status}
                  tone={isReceived ? 'navy' : 'accent'}
                />
              </View>

              <View style={styles.detailBox}>
                <Text style={TYPOGRAPHY.bodyMedium}>
                  Method: {ord.selectedMethod.replace('_', ' ')} | Ref:{' '}
                  {ord.providerPaymentId || ord.bankRefNum || ord.merchantTxnId}
                </Text>
                <Text style={TYPOGRAPHY.caption}>
                  Invoice: {ord.invoiceNumber} |{' '}
                  {ord.paidAt
                    ? `Paid: ${new Date(ord.paidAt).toLocaleString('en-IN')}`
                    : `Created: ${formatDateShort(ord.createdAt)}`}
                </Text>
                <Text style={TYPOGRAPHY.caption} testID={`gateway-settlement-${ord.id}`}>
                  Settlement Status: {ord.settlementStatus}
                  {ord.settlementReference ? ` (UTR: ${ord.settlementReference})` : ''}
                  {ord.splitLabel ? ` | Split: ${ord.splitLabel}` : ''}
                </Text>
                {ord.refundedAmount > 0 ? (
                  <Text style={TYPOGRAPHY.caption}>
                    Refunded: {formatINR(ord.refundedAmount)}
                  </Text>
                ) : null}
              </View>

              {canRefund ? (
                <>
                  <View style={styles.actionRow}>
                    <AppButton
                      label="Receipt PDF"
                      variant="secondary"
                      onPress={() => void handleGatewayOrderPdfAction('RECEIPT', 'DOWNLOAD', ord)}
                      loading={busyReceiptId === `${ord.id}-RECEIPT-DOWNLOAD`}
                      style={styles.flexBtn}
                    />
                    <AppButton
                      label="Invoice PDF"
                      variant="secondary"
                      onPress={() => void handleGatewayOrderPdfAction('INVOICE', 'DOWNLOAD', ord)}
                      loading={busyReceiptId === `${ord.id}-INVOICE-DOWNLOAD`}
                      style={styles.flexBtn}
                    />
                    {refundable > 0 ? (
                      <AppButton
                        label={refundingOrderId === ord.id ? 'Close Refund' : 'Refund'}
                        variant="secondary"
                        onPress={() => {
                          if (refundingOrderId === ord.id) {
                            setRefundingOrderId(null);
                          } else {
                            setRefundingOrderId(ord.id);
                            setRefundAmount(String(refundable));
                            setRefundReason('');
                          }
                        }}
                        testID={`open-refund-${ord.id}`}
                        style={styles.flexBtn}
                      />
                    ) : null}
                  </View>
                </>
              ) : null}

              {refundingOrderId === ord.id ? (
                <View style={styles.detailBox}>
                  <AppInput
                    label={`Refund Amount (Max ${formatINR(refundable)})`}
                    value={refundAmount}
                    onChangeText={setRefundAmount}
                    keyboardType="decimal-pad"
                    testID={`refund-amount-${ord.id}`}
                  />
                  <AppInput
                    label="Refund Reason"
                    value={refundReason}
                    onChangeText={setRefundReason}
                    placeholder="Duplicate payment or checkout adjustment"
                    testID={`refund-reason-${ord.id}`}
                  />
                  <AppButton
                    label="Confirm Gateway Refund"
                    onPress={() => handleConfirmRefund(ord.id)}
                    loading={mutating}
                    testID={`confirm-refund-${ord.id}`}
                  />
                </View>
              ) : null}
            </AppCard>
          );
        })
      )}

      {pendingSubmissions.length === 0 ? (
        <EmptyState
          iconName="checkmark-done-circle-outline"
          title="No Pending Bank Verifications"
          message="Direct resident UPI and NEFT/IMPS submissions waiting for bank statement verification appear here."
        />
      ) : (
        pendingSubmissions.map((sub) => (
          <AppCard key={sub.id} highlighted style={styles.card}>
            <View style={styles.row}>
              <View>
                <Text style={TYPOGRAPHY.h3}>
                  {sub.residentName} - {formatINR(sub.amount)}
                </Text>
                <Text style={TYPOGRAPHY.caption}>
                  {sub.propertyName} | Floor {sub.floorNumber ?? '-'} | Room {sub.roomNumber ?? '-'}
                </Text>
              </View>
              <StatusBadge label="PENDING VERIFICATION" tone="accent" />
            </View>

            <View style={styles.detailBox}>
              <Text style={TYPOGRAPHY.bodyMedium}>UTR / Ref: {sub.utrReference}</Text>
              <Text style={TYPOGRAPHY.caption}>
                Invoice: {sub.invoiceNumber} | Month: {formatDateShort(sub.billingMonth)} | Method:{' '}
                {sub.paymentMethod}
              </Text>
              <Text style={TYPOGRAPHY.caption}>Submitted: {formatDateShort(sub.submittedAt)}</Text>
            </View>

            <AppInput
              label="Verification Remark / Rejection Reason"
              value={submissionRemarks[sub.id] ?? ''}
              onChangeText={(txt) =>
                setSubmissionRemarks((prev) => ({ ...prev, [sub.id]: txt }))
              }
              placeholder="Matched on HDFC statement or UTR not found"
              testID={`verification-remark-${sub.id}`}
            />

            <View style={styles.actionRow}>
              <AppButton
                label="Confirm Payment"
                onPress={() => handleConfirmSubmission(sub.id)}
                loading={mutating}
                testID={`confirm-submission-${sub.id}`}
                style={styles.flexBtn}
              />
              <AppButton
                label="Reject"
                variant="secondary"
                onPress={() => handleRejectSubmission(sub.id)}
                loading={mutating}
                testID={`reject-submission-${sub.id}`}
                style={styles.flexBtn}
              />
            </View>
          </AppCard>
        ))
      )}

      <SectionHeader
        title="Rent Payment Table & Ledger Filters"
        actionLabel={showRecordForm ? 'Close Desk Entry' : 'Record Desk Payment'}
        onActionPress={() => {
          setShowRecordForm((p) => !p);
          if (openInvoices[0]) {
            setSelectedInvoiceId(openInvoices[0].id);
            setAmount(String(openInvoices[0].balanceDue));
          }
        }}
      />

      {showRecordForm ? (
        <AppCard highlighted style={styles.card}>
          <Text style={TYPOGRAPHY.h2}>Record Desk / Offline Cash Payment</Text>
          {openInvoices.length === 0 ? (
            <Text style={TYPOGRAPHY.body}>All current invoices are settled.</Text>
          ) : (
            <FilterChips
              options={openInvoices.map((i) => ({
                value: i.id,
                label: `${i.invoiceNumber} (${formatINR(i.balanceDue)})`,
              }))}
              selectedValue={selectedInvoiceId || openInvoices[0].id}
              onSelect={(val) => {
                setSelectedInvoiceId(val);
                const found = openInvoices.find((i) => i.id === val);
                if (found) setAmount(String(found.balanceDue));
              }}
            />
          )}
          <FilterChips
            options={[
              { value: 'CASH', label: 'Cash' },
              { value: 'UPI_MANUAL', label: 'UPI' },
              { value: 'BANK_TRANSFER', label: 'Bank' },
            ]}
            selectedValue={method}
            onSelect={(val) => setMethod(val as PaymentMethod)}
          />
          <AppInput label="Amount Paid" value={amount} onChangeText={setAmount} keyboardType="number-pad" />
          <AppInput label="Reference / UTR / Receipt No" value={reference} onChangeText={setReference} placeholder="UTR-889212" />
          <AppInput label="Notes" value={notes} onChangeText={setNotes} placeholder="Paid directly at reception" />
          <AppButton label="Confirm & Issue Receipt" onPress={handleRecordPayment} loading={mutating} />
        </AppCard>
      ) : null}

      <AppCard style={styles.card}>
        <FilterChips
          options={[
            { value: 'ALL', label: 'All Statuses' },
            { value: 'PENDING_VERIFICATION', label: 'Pending' },
            { value: 'CONFIRMED', label: 'Confirmed' },
            { value: 'REJECTED', label: 'Rejected' },
          ]}
          selectedValue={ledgerStatus}
          onSelect={(val) => setLedgerStatus(val as 'ALL' | PaymentSubmissionStatus)}
        />
        <View style={styles.rowTwo}>
          <View style={styles.half}>
            <AppInput
              label="Floor"
              value={ledgerFloor}
              onChangeText={setLedgerFloor}
              keyboardType="number-pad"
              placeholder="e.g. 2"
              testID="ledger-floor-input"
            />
          </View>
          <View style={styles.half}>
            <AppInput
              label="Room No"
              value={ledgerRoom}
              onChangeText={setLedgerRoom}
              placeholder="e.g. 204"
              testID="ledger-room-input"
            />
          </View>
        </View>
        <View style={styles.rowTwo}>
          <View style={styles.half}>
            <AppInput
              label="Resident / Invoice / UTR"
              value={ledgerSearch}
              onChangeText={setLedgerSearch}
              placeholder="Search..."
              testID="ledger-search-input"
            />
          </View>
          <View style={styles.half}>
            <AppInput
              label="Month (YYYY-MM-DD)"
              value={ledgerMonth}
              onChangeText={setLedgerMonth}
              placeholder="2026-11-01"
              testID="ledger-month-input"
            />
          </View>
        </View>
        <AppButton
          label="Apply Ledger Filters"
          variant="secondary"
          onPress={handleApplyLedgerFilters}
          loading={loading}
          testID="apply-ledger-filters-button"
        />
      </AppCard>

      {rentLedger.length === 0 ? (
        <EmptyState
          iconName="document-text-outline"
          title="No Rent Ledger Entries"
          message="Invoices and resident payment submissions matching your filters will appear here."
        />
      ) : (
        rentLedger.map((entry) => (
          <AppCard key={entry.id} style={styles.card}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={TYPOGRAPHY.h3}>{entry.residentName}</Text>
                <Text style={TYPOGRAPHY.caption}>
                  {entry.propertyName} | F{entry.floorNumber ?? '-'} | Room {entry.roomNumber ?? '-'}
                </Text>
              </View>
              <StatusBadge
                label={entry.status}
                tone={entry.status === 'CONFIRMED' || entry.status === 'COMPLETED' ? 'navy' : 'accent'}
              />
            </View>
            <View style={styles.ledgerRow}>
              <Text style={TYPOGRAPHY.caption}>
                {entry.invoiceNumber} ({formatDateShort(entry.billingMonth)}) | {formatDateShort(entry.paymentDate)}
              </Text>
              <Text style={TYPOGRAPHY.bodyMedium}>
                Amount: {formatINR(entry.amount)} | Method: {entry.paymentMethod}
              </Text>
              {entry.referenceNumber ? (
                <Text style={TYPOGRAPHY.caption}>
                  UTR / Ref: {entry.referenceNumber}
                  {entry.receiptNumber ? ` | Receipt: ${entry.receiptNumber}` : ''}
                </Text>
              ) : null}
            </View>
            {entry.status === 'CONFIRMED' && entry.submissionId ? (
              <AppButton
                label="Download Receipt PDF"
                variant="secondary"
                onPress={() => handleDownloadLedgerPdf(entry.submissionId!, entry.receiptNumber || entry.invoiceNumber)}
                loading={busyReceiptId === entry.submissionId}
              />
            ) : null}
          </AppCard>
        ))
      )}

      <SectionHeader title="Settled Payment Records" />
      {payments.length === 0 ? (
        <EmptyState
          iconName="cash-outline"
          title="No Confirmed Payments Yet"
          message="Confirmed bank-verified transfers and desk payments appear here."
        />
      ) : (
        payments.map((pay) => (
          <AppCard key={pay.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={TYPOGRAPHY.h2}>{formatINR(pay.amount)}</Text>
              <StatusBadge label={pay.paymentMethod.replace('_', ' ')} tone="navy" />
            </View>
            <Text style={TYPOGRAPHY.caption}>
              Paid At: {formatDateShort(pay.paidAt)} | Ref: {pay.referenceNumber || 'N/A'}
            </Text>
            {pay.notes ? <Text style={TYPOGRAPHY.body}>{pay.notes}</Text> : null}
          </AppCard>
        ))
      )}

      {paymentsMeta.hasNext ? (
        <AppButton
          label={`Load More Payments (${payments.length}/${paymentsMeta.totalElements})`}
          variant="secondary"
          onPress={() => fetchPayments({ page: paymentsMeta.page + 1, append: true })}
        />
      ) : null}
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  rowTwo: { flexDirection: 'row', gap: SPACING.sm },
  half: { flex: 1 },
  detailBox: {
    backgroundColor: COLORS.iceBlueShade,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
    gap: 2,
  },
  ledgerRow: { gap: 2 },
  actionRow: { flexDirection: 'row', gap: SPACING.sm },
  flexBtn: { flex: 1 },
});
