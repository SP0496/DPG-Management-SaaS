import { useSubmission } from './OwnerDetail';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { paise } from './money';
import { randomUUID } from 'expo-crypto';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { FilterChips } from '../../components/FilterChips';
import { LoadingView } from '../../components/LoadingView';
import { ManagementHeader, ManagementSearch } from './ManagementControls';
import { StatusBadge } from '../../components/StatusBadge';
import { usePortalData } from '../../context/PortalDataContext';
import { COLORS, PALETTE } from '../../theme/colors';
import { SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { InvoiceItem, PaymentMethod, RentStatus } from '../../types/domain';
import { currentBillingMonthIso, formatDateShort, formatINR } from '../../utils/displayFormatters';
import {
  downloadAndReportInvoicePdf,
  formatPdfActionFeedback,
  PdfAction,
} from '../../utils/pdfDownloader';

export const RentManagementScreen: React.FC = () => {
  const navigation = useNavigation();
  const {
    ownerProperties,
    selectedProperty,
    invoices,
    invoicesMeta,
    loading,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
    fetchInvoices,
    generateMonthlyInvoices,
    markOverdueInvoices,
    cancelInvoice,
    recordPayment,
  } = usePortalData();

  const [filter, setFilter] = useState<'ALL' | 'OVERDUE' | RentStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showBatchForm, setShowBatchForm] = useState(false);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>(selectedProperty?.id ?? 'ALL');
  const [billingMonth, setBillingMonth] = useState(currentBillingMonthIso());
  const [utilityCharges, setUtilityCharges] = useState('0');

  const [payingInvoice, setPayingInvoice] = useState<InvoiceItem | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [payRef, setPayRef] = useState('');
  const operation = React.useRef<{payload:string; key:string} | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const {busy,submit}=useSubmission(setFeedback);
  const [busyPdfInvoiceId, setBusyPdfInvoiceId] = useState<string | null>(null);

  const applyFilter = async (nextFilter: 'ALL' | 'OVERDUE' | RentStatus, q = searchQuery) => {
    setFilter(nextFilter);
    await fetchInvoices({
      overdueOnly: nextFilter === 'OVERDUE' ? true : undefined,
      status:
        nextFilter === 'ALL' || nextFilter === 'OVERDUE' ? undefined : (nextFilter as RentStatus),
      search: q.trim() || undefined,
      page: 0,
    });
  };

  const handleBatchGenerate = async () => {
    if (!Number.isSafeInteger(paise(utilityCharges))) {
      setFeedback('Enter non-negative utility charges with at most two decimal places.');
      return;
    }
    const res = await generateMonthlyInvoices({
      propertyId: selectedPropertyId === 'ALL' ? undefined : selectedPropertyId,
      billingMonth,
      utilityCharges: Number(utilityCharges),
    });
    setFeedback(`Generated ${res.createdCount} invoices (${res.skippedCount} skipped as duplicates).`);
    setShowBatchForm(false);
  };

  const handleMarkOverdue = async () => {
    const count = await markOverdueInvoices();
    setFeedback(`${count} past-due invoices transitioned to OVERDUE.`);
  };

  const handleRecordCashPayment = async () => {
    if (!payingInvoice || !paise(payAmount) || paise(payAmount) > paise(String(payingInvoice.balanceDue))) {
      setFeedback('Enter a positive amount no greater than the current balance.');
      return;
    }
    const payload = {
      invoiceId: payingInvoice.id,
      paymentMethod: payMethod,
      amount: Number(payAmount),
      referenceNumber: payRef.trim() || undefined,
      notes: 'Recorded from Owner Rent Management',
    };
    const signature = JSON.stringify(payload);
    if (operation.current?.payload !== signature) operation.current = {payload:signature,key:randomUUID()};
    try {
      await recordPayment({...payload,idempotencyKey:operation.current.key});
    } catch(e) {
      setFeedback(e instanceof Error ? e.message : 'Unable to record payment.');
      return;
    }
    operation.current = null;
    setFeedback(`Payment recorded for ${payingInvoice.invoiceNumber}.`);
    setPayingInvoice(null);
    setPayAmount('');
    setPayRef('');
  };

  const handleInvoicePdfAction = async (inv: InvoiceItem, action: PdfAction) => {
    if (inv.status !== 'PAID') {
      return;
    }
    setBusyPdfInvoiceId(`${inv.id}-${action}`);
    try {
      const result = await downloadAndReportInvoicePdf(inv.id, inv.invoiceNumber, {
        inline: action === 'VIEW',
        action,
      });
      setFeedback(formatPdfActionFeedback('invoice', result));
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to process paid invoice PDF.');
    } finally {
      setBusyPdfInvoiceId(null);
    }
  };

  if (loading && invoices.length === 0) {
    return <LoadingView fullscreen message="Loading rent invoices..." />;
  }

  return (
    <AppScreen
      refreshing={refreshing}
      onRefresh={refreshAll}
      header={
        <ManagementHeader
          title="Rent & Monthly Billing"
          subtitle={selectedProperty?.name}
          back={navigation.goBack}
          action={showBatchForm ? 'Close' : 'Generate Monthly'}
          onAction={() => setShowBatchForm((p) => !p)}
        />
      }
    >

      {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}
      {feedback ? (
        <AppCard highlighted>
          <Text style={TYPOGRAPHY.bodyMedium}>{feedback}</Text>
        </AppCard>
      ) : null}

      <AppButton
        label="Scan & Mark Overdue"
        variant="secondary"
        onPress={() => submit(handleMarkOverdue)}
        loading={busy || mutating}
      />

      {showBatchForm ? (
        <AppCard highlighted style={styles.formCard}>
          <Text style={TYPOGRAPHY.h2}>Generate Monthly Rent Invoices</Text>
          <FilterChips branded
            options={[
              { value: 'ALL', label: 'All Properties' },
              ...ownerProperties.map((p) => ({ value: p.id, label: p.name })),
            ]}
            selectedValue={selectedPropertyId}
            onSelect={setSelectedPropertyId}
          />
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppInput
                label="Billing Month (YYYY-MM-DD)"
                value={billingMonth}
                onChangeText={setBillingMonth}
                testID="billing-month-input"
              />
            </View>
            <View style={styles.half}>
              <AppInput
                label="Utility Charges"
                value={utilityCharges}
                onChangeText={setUtilityCharges}
                keyboardType="number-pad"
              />
            </View>
          </View>
          <AppButton
            label="Run Monthly Invoice Batch"
            onPress={()=>submit(handleBatchGenerate)}
            loading={busy||mutating}
            testID="run-batch-invoices-button"
          />
        </AppCard>
      ) : null}

      {payingInvoice ? (
        <AppCard highlighted style={styles.formCard}>
          <Text style={TYPOGRAPHY.h2}>Record Payment · {payingInvoice.invoiceNumber}</Text>
          <Text style={TYPOGRAPHY.caption}>{formatDateShort(payingInvoice.billingMonth)} · Due {formatINR(payingInvoice.balanceDue)}</Text>
          <Text style={TYPOGRAPHY.body}>Record only money already received. This does not initiate a transfer.</Text>
          <Text style={TYPOGRAPHY.label}>Payment Method *</Text>
          <FilterChips branded
            options={[
              { value: 'CASH' , label: 'Cash' },
              { value: 'UPI_MANUAL', label: 'UPI Manual' },
              { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
            ]}
            selectedValue={payMethod}
            onSelect={(val) => setPayMethod(val as PaymentMethod)}
          />
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppInput
                label="Amount Received (₹) *"
                value={payAmount}
                onChangeText={setPayAmount}
                keyboardType="decimal-pad"
                testID="cash-amount-input"
              />
            </View>
            <View style={styles.half}>
              <AppInput
                label="Receipt / Ref No"
                value={payRef}
                onChangeText={setPayRef}
                placeholder="RCP-101"
              />
            </View>
          </View>
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppButton
                label="Confirm Payment"
                onPress={()=>submit(handleRecordCashPayment)}
                loading={busy||mutating}
                testID="confirm-cash-payment-button"
              />
            </View>
            <View style={styles.half}>
              <AppButton label="Cancel" variant="secondary" onPress={() => setPayingInvoice(null)} />
            </View>
          </View>
        </AppCard>
      ) : null}

      <FilterChips branded
        options={[
          { value: 'ALL', label: 'All' },
          { value: 'OVERDUE', label: 'Overdue' },
          { value: 'ISSUED', label: 'Issued' },
          { value: 'PARTIALLY_PAID', label: 'Partial' },
          { value: 'PAID', label: 'Paid' },
        ]}
        selectedValue={filter}
        onSelect={(val) => applyFilter(val as 'ALL' | 'OVERDUE' | RentStatus, searchQuery)}
      />

      <ManagementSearch
        label="Search invoice number"
        value={searchQuery}
        setValue={setSearchQuery}
        onSearch={() => applyFilter(filter, searchQuery)}
      />

      {invoices.length === 0 ? (
        <EmptyState
          iconName="receipt-outline"
          title="No Invoices Matching Filter"
          message="Use Generate Monthly Rent Invoices to bill all active tenant stays."
        />
      ) : (
        invoices.map((inv) => (
          <AppCard key={inv.id} highlighted={inv.status === 'OVERDUE'} style={styles.invoiceCard}>
            <View style={styles.headerRow}>
              <View style={styles.headerCopy}>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={TYPOGRAPHY.h3}>{inv.invoiceNumber}</Text>
                <Text style={TYPOGRAPHY.caption}>
                  Month: {formatDateShort(inv.billingMonth)} · Due: {formatDateShort(inv.dueDate)}
                </Text>
              </View>
              <StatusBadge
                label={inv.status.replace(/_/g, ' ')}
                tone={
                  inv.status === 'PAID'
                    ? 'success'
                    : inv.status === 'OVERDUE'
                      ? 'error'
                      : inv.status === 'PARTIALLY_PAID'
                        ? 'warning'
                        : inv.status === 'CANCELLED'
                          ? 'neutral'
                          : 'brand'
                }
              />
            </View>

            <View style={styles.amountsRow}>
              <Text style={styles.amtLabel}>Total: {formatINR(inv.totalAmount)}</Text>
              <Text style={styles.amtLabel}>Paid: {formatINR(inv.paidAmount)}</Text>
              <Text style={styles.amtDue}>Due: {formatINR(inv.balanceDue)}</Text>
            </View>

            {inv.status === 'PAID' ? (
              <>
                <View style={styles.rowTwo}>
                  <View style={styles.half}>
                    <AppButton
                      label="View PDF"
                      variant="secondary"
                      onPress={() => void handleInvoicePdfAction(inv, 'VIEW')}
                      loading={busyPdfInvoiceId === `${inv.id}-VIEW`}
                      testID={`owner-invoice-view-pdf-${inv.id}`}
                    />
                  </View>
                  <View style={styles.half}>
                    <AppButton
                      label="Download PDF"
                      onPress={() => void handleInvoicePdfAction(inv, 'DOWNLOAD')}
                      loading={busyPdfInvoiceId === `${inv.id}-DOWNLOAD`}
                      testID={`owner-invoice-pdf-${inv.id}`}
                    />
                  </View>
                </View>
                <View style={styles.rowTwo}>
                  <View style={styles.half}>
                    <AppButton
                      label="Share PDF"
                      variant="secondary"
                      onPress={() => void handleInvoicePdfAction(inv, 'SHARE')}
                      loading={busyPdfInvoiceId === `${inv.id}-SHARE`}
                      testID={`owner-invoice-share-pdf-${inv.id}`}
                    />
                  </View>
                  <View style={styles.half}>
                    <AppButton
                      label="Print PDF"
                      variant="secondary"
                      onPress={() => void handleInvoicePdfAction(inv, 'PRINT')}
                      loading={busyPdfInvoiceId === `${inv.id}-PRINT`}
                      testID={`owner-invoice-print-pdf-${inv.id}`}
                    />
                  </View>
                </View>
              </>
            ) : null}

            {inv.status !== 'PAID' && inv.status !== 'CANCELLED' ? (
              <View style={styles.rowTwo}>
                <View style={styles.half}>
                  <AppButton
                    label="Record Cash"
                    onPress={() => {
                      setPayingInvoice(inv);
                      setPayAmount(String(inv.balanceDue));
                      setPayMethod('CASH');
                    }}
                  />
                </View>
                <View style={styles.half}>
                  <AppButton
                    label="Cancel Invoice"
                    variant="outline"
                    onPress={() =>
                      Alert.alert(
                        'Cancel invoice?',
                        `Cancel ${inv.invoiceNumber} (${formatINR(inv.balanceDue)} due)?`,
                        [
                          { text: 'Keep Invoice', style: 'cancel' },
                          {
                            text: 'Cancel Invoice',
                            style: 'destructive',
                            onPress: () => {
                              void cancelInvoice(inv.id).catch((e) =>
                                setFeedback(e instanceof Error ? e.message : 'Unable to cancel invoice.')
                              );
                            },
                          },
                        ]
                      )
                    }
                  />
                </View>
              </View>
            ) : null}
          </AppCard>
        ))
      )}

      {invoicesMeta.hasNext ? (
        <AppButton
          label={`Load More Invoices (${invoices.length}/${invoicesMeta.totalElements})`}
          variant="secondary"
          onPress={() =>
            fetchInvoices({
              overdueOnly: filter === 'OVERDUE' ? true : undefined,
              status: filter === 'ALL' || filter === 'OVERDUE' ? undefined : (filter as RentStatus),
              search: searchQuery.trim() || undefined,
              page: invoicesMeta.page + 1,
              append: true,
            })
          }
        />
      ) : null}
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  formCard: { gap: SPACING.sm },
  rowTwo: { flexDirection: 'row', flexWrap:'wrap', gap: SPACING.sm },
  half: { flexGrow:1,flexBasis:136 },
  invoiceCard: { gap: SPACING.sm },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  headerCopy: { flex: 1, minWidth: 150 },
  amountsRow: {
    flexDirection: 'row',
    flexWrap:'wrap',gap:8,justifyContent:'space-between',
    backgroundColor: COLORS.canvas,
    padding: SPACING.sm,
    borderRadius: 8,
  },
  amtLabel: { ...TYPOGRAPHY.label,fontVariant:['tabular-nums'], color: COLORS.midnightNavy },
  amtDue: { ...TYPOGRAPHY.label,fontVariant:['tabular-nums'], color: PALETTE.error },
});
