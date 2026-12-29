import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { OwnerTabParamList } from '../../navigation/OwnerNavigator';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { usePropertyRecords } from './usePropertyRecords';
import { pgApi } from '../../api/pgApi';
import { TenantPaymentHistory } from './TenantPaymentHistory';
import { AppButton } from '../../components/AppButton';
import { OwnerDetail, DetailRow, useSubmission } from './OwnerDetail';
import { ManagementHeader } from './ManagementControls';
import { StatCard, needsFullStatWidth } from './StatCard';
import { currency, paise } from './money';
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
  downloadAndReportReceiptPdf,
  formatPdfActionFeedback,
} from '../../utils/pdfDownloader';

export const OwnerPaymentsScreen: React.FC = () => {
  const { width, fontScale } = useWindowDimensions();
  const navigation = useNavigation<BottomTabNavigationProp<OwnerTabParamList,'OwnerPayments'>>();
  const route = useRoute<RouteProp<OwnerTabParamList,'OwnerPayments'>>();
  React.useEffect(()=>{
    if (route.params?.action === 'record') {
      startRecord();
      navigation.setParams({action:undefined});
    }
  },[route.params?.action, navigation]);
  const {
    invoices: pageInvoices, invoicesMeta, selectedProperty, rooms, bookings, ownerBeds,
    payments,
    paymentsMeta,
    residents, fetchPaymentReceipt, activeReceipt, clearActiveReceipt,
    paymentSubmissions,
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
  } = usePortalData();

  const showReceipt = async (paymentId:string,action:'VIEW'|'SHARE') => {
    if (!activeReceipt || activeReceipt.paymentId !== paymentId) return;
    setBusyReceiptId(paymentId);
    try {
      const outcome = await downloadAndReportReceiptPdf({ paymentId, action, inline:action==='VIEW', receiptNumber:activeReceipt.receiptNumber });
      setFeedback(formatPdfActionFeedback('receipt',outcome));
    } catch(e) {
      setFeedback(e instanceof Error ? e.message : 'Unable to process receipt.');
    } finally {
      setBusyReceiptId(null);
    }
  };

  const [showRecordForm, setShowRecordForm] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  // Verification remarks & rejection reasons mapped by submissionId
  const [submissionRemarks, setSubmissionRemarks] = useState<Record<string, string>>({});
  const operation = React.useRef<{payload:string; key:string} | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyReceiptId, setBusyReceiptId] = useState<string | null>(null);

  // Rent payment ledger filters
  const [ledgerFloor, setLedgerFloor] = useState('');
  const [ledgerRoom, setLedgerRoom] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerMonth, setLedgerMonth] = useState('');
  const [ledgerStatus, setLedgerStatus] = useState<'ALL' | PaymentSubmissionStatus>('ALL');

  const {busy, submit} = useSubmission(setFeedback);
  const [query,setQuery] = useState('');
  const [filter,setFilter] = useState('All');
  const [detailId,setDetailId] = useState('');
  const allInvoices = usePropertyRecords(selectedProperty?.id, pageInvoices, invoicesMeta, pgApi.searchInvoices);
  const invoices = allInvoices.records;
  const [limit, setLimit] = useState(12);
  const invoiceProgress = allInvoices.failed
    ? <ErrorBanner message="Only some invoices are available." onRetry={allInvoices.retry} />
    : allInvoices.loading ? <LoadingView message="Loading remaining invoices…" /> : null;
  const [invoiceId, setInvoiceId] = useState('');
  const invoiceHistory = invoices.find(i => i.id === invoiceId);
  const [history,setHistory] = useState(false);
  const receipt = activeReceipt?.paymentId === detailId && detailId ? activeReceipt : null;
  const receiptTenant = payments.find(p => p.id === detailId)?.residentId
    ?? invoices.find(i => i.id === receipt?.invoiceId)?.residentId;
  const [period,setPeriod] = useState('');
  const months = [...new Set(invoices.map(i=>i.billingMonth?.slice(0,7)).filter(Boolean))].sort().reverse();
  const current = new Date().toLocaleDateString('en-IN',{month:'long',year:'numeric'});
  const monthLabel = (month:string) => !month ? '—' : new Date(month.slice(0,7)+'-01').toLocaleDateString('en-IN',{month:'long',year:'numeric',timeZone:'UTC'});
  const openInvoices = invoices.filter((i) => i.status !== 'PAID' && i.status !== 'CANCELLED');

  const pendingSubmissions = useMemo(
    () => paymentSubmissions.filter((s) => s.status === 'PENDING_VERIFICATION'),
    [paymentSubmissions]
  );

  const handleRecordPayment = async () => {
    const invId = selectedInvoiceId;
    const balance = openInvoices.find(i => i.id === invId)?.balanceDue;
    if (!balance || !paise(amount) || paise(amount) > paise(String(balance))) {
      setFeedback('Select an open invoice and enter a positive payment up to its balance.');
      return;
    }
    if (method !== 'CASH' && !reference.trim()) {
      setFeedback('Enter the verified transaction reference.');
      return;
    }
    const payload = {
      invoiceId: invId,
      paymentMethod: method,
      amount: Number(amount),
      referenceNumber: reference.trim() || undefined,
      notes: notes.trim() || undefined,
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
    setShowRecordForm(false);
    setAmount('');
    setReference('');
    setNotes('');
    setSelectedInvoiceId('');
    setFeedback('Payment recorded and invoice balance updated.');
  };

  const handleConfirmSubmission = async (submissionId: string) => {
    const remark = (submissionRemarks[submissionId] || '').trim();
    if (remark.length < 3) {
      setFeedback('Verify the credit against your bank statement and add a verification remark.');
      return;
    }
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
      `Submission ${rejected.utrReference} marked REJECTED. No credit was applied.`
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

  const tenant = (id:string)=>residents.find(r=>r.userId===id)?.fullName;
  const selected = openInvoices.find(i=>i.id===selectedInvoiceId);
  const visibleInvoices=invoices.filter(i=>i.status!=='CANCELLED' && (!period || i.billingMonth?.startsWith(period))
    && (filter==='All' || (filter==='Pending' ? !['PAID','OVERDUE'].includes(i.status) : i.status===filter.toUpperCase()))
    && [i.invoiceNumber,tenant(i.residentId)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  function startRecord(id='') {
    setSelectedInvoiceId(id);
    setAmount(String(openInvoices.find(i=>i.id===id)?.balanceDue ?? ''));
    setReference(''); setNotes(''); setMethod('CASH'); setFeedback(null); setShowRecordForm(true);
  }
  async function openReceipt(id:string) {
    if (busyReceiptId) return;
    setBusyReceiptId(id); setFeedback(null); setHistory(false);
    try { await fetchPaymentReceipt(id); setDetailId(id); }
    catch(e) { setFeedback(e instanceof Error ? e.message : 'Unable to open receipt.'); }
    finally { setBusyReceiptId(null); }
  }
  if (!showRecordForm && !receipt && loading && payments.length === 0 && paymentSubmissions.length === 0) {
    return <LoadingView message="Loading payments and bank verification queue..." />;
  }

  const compact = width / fontScale < 310;
  const expectedLabel = dashboardStats?.expectedMonthlyRent == null ? '—' : formatINR(dashboardStats.expectedMonthlyRent);
  const collectedLabel = formatINR(dashboardStats?.collectedThisMonth ?? 0);
  const outstandingLabel = formatINR(dashboardStats?.pendingRentTotal ?? 0);
  const overdueLabel = formatINR(dashboardStats?.overdueRentTotal ?? 0);
  const stackRow1 = compact || [expectedLabel, collectedLabel].some((v) => needsFullStatWidth(v, width, fontScale));
  const stackRow2 = compact || [outstandingLabel, overdueLabel].some((v) => needsFullStatWidth(v, width, fontScale));

  return (
    <AppScreen
      refreshing={refreshing}
      onRefresh={refreshAll}
      header={
        <ManagementHeader
          title="Payments"
          subtitle={selectedProperty ? `${selectedProperty.name} · Rent collection & dues` : 'Rent collection & dues'}
          action="Record"
          onAction={() => startRecord()}
        />
      }
    >
      {showRecordForm && <OwnerDetail title="Record Payment" footer={<>
        <AppButton label="Record Payment" disabled={!selected} loading={busy||mutating} onPress={()=>submit(handleRecordPayment)} />
        <AppButton label="Cancel" variant="outline" disabled={busy} onPress={()=>setShowRecordForm(false)} />
          </>} close={()=>{if(!busy)setShowRecordForm(false);}}>
        <Text style={TYPOGRAPHY.bodyMedium}>{selectedProperty?.name}</Text>
        <AppCard style={styles.card}>
          <Text style={TYPOGRAPHY.label}>Select Tenant *</Text>
          {openInvoices.length ? <FilterChips branded options={openInvoices.map(i=>({value:i.id,
            label:(tenant(i.residentId) || i.invoiceNumber)+' · '+monthLabel(i.billingMonth)+' · '+formatINR(i.balanceDue)}))}
            selectedValue={selectedInvoiceId} onSelect={startRecord} /> : <Text style={TYPOGRAPHY.body}>No open invoices loaded.</Text>}
          {invoiceProgress}
          <DetailRow label="Billing Period" value={selected && monthLabel(selected.billingMonth)} />
          {selected && <DetailRow label="Invoice" value={selected.invoiceNumber} />}
          <DetailRow label="Payment Date" value="Recorded by server on submission" />
          {selected && <DetailRow label="Outstanding" value={formatINR(selected.balanceDue)}/>}
          <AppInput label="Amount Received (₹) *" prefixText="₹" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
          {selected && amount !== '' && (!paise(amount) || paise(amount) > paise(String(selected.balanceDue))) &&
            <Text accessibilityLiveRegion="polite" style={{color:'#B91C1C'}}>Enter a positive amount up to {formatINR(selected.balanceDue)}.</Text>}
          <Text style={TYPOGRAPHY.label}>Payment Method *</Text>
          <FilterChips branded options={[{value:'UPI_MANUAL',label:'UPI'},{value:'BANK_TRANSFER',label:'Bank'},{value:'CASH',label:'Cash'}]} selectedValue={method} onSelect={v=>setMethod(v as PaymentMethod)} />
          <AppInput label={method==='CASH'?'Receipt reference (optional)':'UPI / Bank Reference *'} value={reference} onChangeText={setReference}/>
          <AppInput label="Notes" value={notes} onChangeText={setNotes} multiline />
          <Text style={TYPOGRAPHY.caption}>Only record money already received. This does not initiate a bank transfer.</Text>
        </AppCard>
        {feedback && <Text accessibilityRole="alert" style={TYPOGRAPHY.body}>{feedback}</Text>}
      </OwnerDetail>}
      {invoiceHistory && selectedProperty && !receipt && (
        <OwnerDetail scrollable={false} title="Invoice Payments" close={() => {setInvoiceId('');setFeedback(null);}}>
          <TenantPaymentHistory propertyId={selectedProperty.id} residentId={invoiceHistory.residentId}
            invoiceId={invoiceHistory.id} onReceipt={openReceipt} listHeader={
              <View style={{gap: 12}}>
                <Text style={TYPOGRAPHY.h3}>{invoiceHistory.invoiceNumber}</Text>
                <Text style={TYPOGRAPHY.body}>{tenant(invoiceHistory.residentId)}</Text>
                {feedback && <ErrorBanner message={feedback} onDismiss={() => setFeedback(null)} />}
              </View>
            } />
        </OwnerDetail>
      )}
      {receipt && <OwnerDetail title="Payment Details" close={()=>{setDetailId('');clearActiveReceipt();}}>
        <AppCard style={{alignItems:'center',gap:8}}>
          <StatusBadge label={receipt.status==='COMPLETED'?'Verified':receipt.status.replace(/_/g,' ')} tone={receipt.status==='COMPLETED'?'success':'brand'}/>
          <Text style={TYPOGRAPHY.body}>Rent · {monthLabel(receipt.billingMonth)}</Text>
          <Text style={[TYPOGRAPHY.hero,{fontVariant:['tabular-nums']}]}>{formatINR(receipt.amount)}</Text>
          <Text style={TYPOGRAPHY.caption}>Paid on {formatDateShort(receipt.paidAt)}</Text>
        </AppCard>
        <AppCard style={styles.card}>
          <Text style={TYPOGRAPHY.h3}>Tenant & Property</Text>
          <DetailRow label="Tenant" value={receipt.residentName}/>
          <DetailRow label="Property" value={receipt.propertyName}/>
          <DetailRow label="Room & Bed" value={'Room '+receipt.roomNumber+' · Bed '+receipt.bedNumber}/>
        </AppCard>
        <AppCard style={styles.card}>
          <Text style={TYPOGRAPHY.h3}>Transaction Details</Text>
          <DetailRow label="Billing Period" value={monthLabel(receipt.billingMonth)}/>
          <DetailRow label="Payment Method" value={receipt.paymentMethod.replace(/_/g,' ')}/>
          <DetailRow label="Transaction Reference" value={receipt.referenceNumber}/>
          <DetailRow label="Receipt Number" value={receipt.receiptNumber}/>
        </AppCard>
        {feedback && <Text style={TYPOGRAPHY.body}>{feedback}</Text>}
        <AppButton label="View Receipt" iconName="receipt-outline" loading={!!busyReceiptId} onPress={()=>showReceipt(receipt.paymentId,'VIEW')}/>
        <AppButton label="Share Receipt" iconName="share-outline" variant="outline" loading={!!busyReceiptId} onPress={()=>showReceipt(receipt.paymentId,'SHARE')}/>
        {receiptTenant && selectedProperty && <>
          <AppButton label={history?'Hide Payment History':'View Tenant Payment History'} variant="secondary" onPress={()=>setHistory(!history)}/>
          {history && <TenantPaymentHistory propertyId={selectedProperty.id} residentId={receiptTenant} />}
        </>}
      </OwnerDetail>}
      {dashboardStats ? (
        <View style={{ gap: 12 }}>
          <AppCard style={{alignItems:'center',gap:4}}>
            <Text style={TYPOGRAPHY.h3}>{current}</Text>
            <Text style={TYPOGRAPHY.caption}>{dashboardStats.paidResidentsCount ?? '—'} Paid · {dashboardStats.pendingResidentsCount ?? '—'} Unpaid</Text>
          </AppCard>
          <View style={stackRow1 ? styles.stack : styles.pair}>
            <StatCard layout={stackRow1 ? 'stacked' : 'paired'} label="Expected Rent" value={expectedLabel} caption={dashboardStats.activeBookings + ' active stays'} iconName="home-outline" />
            <StatCard layout={stackRow1 ? 'stacked' : 'paired'} label="Collected Rent" value={collectedLabel} caption={(dashboardStats.paidResidentsCount ?? '—') + ' tenants paid'} iconName="wallet-outline" />
          </View>
          <View style={stackRow2 ? styles.stack : styles.pair}>
            <StatCard layout={stackRow2 ? 'stacked' : 'paired'} label="Outstanding" value={outstandingLabel} caption={(dashboardStats.pendingResidentsCount ?? '—') + ' unpaid'} iconName="time-outline" />
            <StatCard layout={stackRow2 ? 'stacked' : 'paired'} label="Overdue" value={overdueLabel} caption={dashboardStats.overdueInvoicesCount + ' invoices overdue'} iconName="alert-circle-outline" accent={dashboardStats.overdueInvoicesCount > 0} />
          </View>
        </View>
      ) : null}

      {dashboardStats?.heldDepositsPaise != null && <AppCard
        style={styles.row} onPress={() => navigation.navigate('LeavingResidents',{page:'ACTIVE'})}>
        <Text style={TYPOGRAPHY.h3}>Security Deposits Held</Text>
        <Text style={TYPOGRAPHY.h3}>{currency(dashboardStats.heldDepositsPaise)}</Text>
      </AppCard>}
      {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}
      {feedback && !showRecordForm && !receipt && !invoiceHistory ? (
        <AppCard highlighted>
          <Text style={TYPOGRAPHY.bodyMedium}>{feedback}</Text>
        </AppCard>
      ) : null}

      <AppInput label="Search payments" hideLabel iconName="search" placeholder="Search tenant or invoice" value={query} onChangeText={setQuery} />
      <FilterChips branded options={['All','Overdue','Pending','Paid','Deposits'].map(value=>({value,label:value}))}
        selectedValue={filter} onSelect={value=>value==='Deposits' ? navigation.navigate('LeavingResidents',{page:'ACTIVE'}) : setFilter(value)} />
      {months.length > 1 && <FilterChips branded options={[{value:'',label:'All months'},...months.map(value=>({value,label:monthLabel(value)}))]}
        selectedValue={period} onSelect={setPeriod} />}
      {!invoiceProgress && visibleInvoices.length===0 && <Text style={TYPOGRAPHY.caption}>No matching invoices in the loaded records.</Text>}
      {invoiceProgress}
      {visibleInvoices.slice(0,limit).map(invoice=>{
        const booking=bookings.find(b=>b.id===invoice.bookingId);
        const room=rooms.find(r=>r.id===booking?.roomId);
        const bed=ownerBeds.find(b=>b.id===booking?.bedId);
        const paid=invoice.status==='PAID';
        const payment=payments.find(p=>p.invoiceId===invoice.id && p.status==='COMPLETED');
        return <AppCard key={invoice.id} style={styles.card}
          onPress={paid ? payment ? ()=>openReceipt(payment.id) : selectedProperty ? ()=>{setFeedback(null);setInvoiceId(invoice.id);} : undefined : ()=>startRecord(invoice.id)}>
          <View style={styles.row}>
            <Text style={[TYPOGRAPHY.h3, styles.cardTitle]}>{tenant(invoice.residentId) || invoice.invoiceNumber}</Text>
            <StatusBadge label={paid?'Paid':invoice.status==='OVERDUE'?'Overdue':'Pending'} tone={paid?'success':invoice.status==='OVERDUE'?'error':'warning'} />
          </View>
          <Text style={TYPOGRAPHY.caption}>{[room && 'Room '+room.roomNumber, bed && 'Bed '+bed.bedCode, paid && invoice.paidAt ? 'Paid '+formatDateShort(invoice.paidAt) : 'Due '+formatDateShort(invoice.dueDate)].filter(Boolean).join(' · ')}</Text>
          <View style={styles.row}>
            <Text style={TYPOGRAPHY.body}>Monthly rent {formatINR(invoice.baseRent)}</Text>
            <Text style={[TYPOGRAPHY.h3,{color:paid?'#047857':invoice.status==='OVERDUE'?'#DC2626':'#92400E',fontVariant:['tabular-nums']}]}>
              {paid?'Paid ':'Due '}{formatINR(paid?invoice.paidAmount:invoice.balanceDue)}</Text>
          </View>
        </AppCard>;
      })}
      {visibleInvoices.length > limit && <AppButton variant="secondary" label="Load more invoices" onPress={()=>setLimit(n=>n+12)} />}
      <AppButton variant="outline" label="Rent & dues" onPress={()=>navigation.navigate('RentManagement')} />
      <SectionHeader title="Pending Bank Verification Queue" />
      {pendingSubmissions.length > 0 && <Text style={TYPOGRAPHY.caption}>{pendingSubmissions.length} pending</Text>}
      {pendingSubmissions.length === 0 ? (
        <EmptyState
          iconName="checkmark-done-circle-outline"
          title="No Pending Bank Verifications"
          message="Direct tenant UPI and NEFT/IMPS submissions waiting for bank statement verification appear here."
        />
      ) : (
        pendingSubmissions.map((sub) => (
          <AppCard key={sub.id} highlighted style={styles.card}>
            <View style={styles.row}>
              <View style={styles.cardTitle}>
                <Text style={TYPOGRAPHY.h3}>
                  {sub.residentName} · {formatINR(sub.amount)}
                </Text>
                <Text style={TYPOGRAPHY.caption}>
                  {[sub.propertyName, sub.floorNumber != null ? `Floor ${sub.floorNumber}` : null, sub.roomNumber ? `Room ${sub.roomNumber}` : null].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <StatusBadge label="PENDING VERIFICATION" tone="warning" />
            </View>

            <View style={styles.detailBox}>
              <Text style={TYPOGRAPHY.bodyMedium}>UTR / Ref: {sub.utrReference}</Text>
              <Text style={TYPOGRAPHY.caption}>
                Invoice: {sub.invoiceNumber} · {formatDateShort(sub.billingMonth)} · {sub.paymentMethod.replace(/_/g, ' ')}
              </Text>
              <Text style={TYPOGRAPHY.caption}>Submitted: {formatDateShort(sub.submittedAt)}</Text>
            </View>

            <AppInput
              label="Verification Remark / Rejection Reason"
              value={submissionRemarks[sub.id] ?? ''}
              onChangeText={(txt) =>
                setSubmissionRemarks((prev) => ({ ...prev, [sub.id]: txt }))
              }
              placeholder="Confirm bank credit or explain rejection"
              testID={`verification-remark-${sub.id}`}
            />

            <View style={styles.actionRow}>
              <AppButton
                label="Confirm Bank Credit"
                onPress={() => submit(()=>handleConfirmSubmission(sub.id))}
                loading={busy||mutating}
                testID={`confirm-submission-${sub.id}`}
                style={styles.flexBtn}
              />
              <AppButton
                label="Reject"
                variant="secondary"
                onPress={() => submit(()=>handleRejectSubmission(sub.id))}
                loading={busy||mutating}
                testID={`reject-submission-${sub.id}`}
                style={styles.flexBtn}
              />
            </View>
          </AppCard>
        ))
      )}

      <SectionHeader title="Rent Payment Ledger" />
      <AppCard style={styles.card}>
        <FilterChips branded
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
              label="Tenant / Invoice / UTR"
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
          onPress={()=>submit(handleApplyLedgerFilters)}
          loading={loading}
          testID="apply-ledger-filters-button"
        />
      </AppCard>

      {rentLedger.length === 0 ? (
        <EmptyState
          iconName="document-text-outline"
          title="No Rent Ledger Entries"
          message="Invoices and tenant payment submissions matching your filters will appear here."
        />
      ) : (
        rentLedger.map((entry) => (
          <AppCard key={entry.id} style={styles.card}>
            <View style={styles.row}>
              <View style={styles.cardTitle}>
                <Text style={TYPOGRAPHY.h3}>{entry.residentName}</Text>
                <Text style={TYPOGRAPHY.caption}>
                  {[entry.propertyName, entry.floorNumber != null ? `F${entry.floorNumber}` : null, entry.roomNumber ? `Room ${entry.roomNumber}` : null].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <StatusBadge
                label={entry.status.replace(/_/g, ' ')}
                tone={
                  entry.status === 'CONFIRMED' || entry.status === 'COMPLETED'
                    ? 'success'
                    : entry.status === 'REJECTED'
                      ? 'error'
                      : 'warning'
                }
              />
            </View>
            <View style={styles.ledgerRow}>
              <Text style={TYPOGRAPHY.caption}>
                {entry.invoiceNumber} ({formatDateShort(entry.billingMonth)}) · {formatDateShort(entry.paymentDate)}
              </Text>
              <Text style={TYPOGRAPHY.bodyMedium}>
                {formatINR(entry.amount)} · {entry.paymentMethod.replace(/_/g, ' ')}
              </Text>
              {entry.referenceNumber ? (
                <Text style={TYPOGRAPHY.caption}>
                  UTR / Ref: {entry.referenceNumber}
                  {entry.receiptNumber ? ` · Receipt: ${entry.receiptNumber}` : ''}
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
              <View style={[styles.cardTitle, { gap: 4 }]}>
                <Text style={TYPOGRAPHY.caption}>{tenant(pay.residentId) || 'Verified payment'}</Text>
                <Text style={[TYPOGRAPHY.h2, { fontVariant: ['tabular-nums'] }]}>{formatINR(pay.amount)}</Text>
              </View>
              <StatusBadge label={pay.paymentMethod.replace(/_/g, ' ')} tone="neutral" />
            </View>
            <Text style={TYPOGRAPHY.caption}>
              Paid {formatDateShort(pay.paidAt)} · Ref: {pay.referenceNumber || 'N/A'}
            </Text>
            {pay.notes ? <Text style={TYPOGRAPHY.body}>{pay.notes}</Text> : null}
            {pay.status === 'COMPLETED' && <AppButton label="Payment Details" variant="outline" loading={busyReceiptId===pay.id} onPress={()=>openReceipt(pay.id)} />}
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
  cardTitle: { flex: 1, minWidth: 110 },
  stack: { gap: SPACING.md },
  pair: { flexDirection: 'row', alignItems: 'stretch', gap: SPACING.md },
  row: { flexDirection: 'row', flexWrap:'wrap', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  rowTwo: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  half: { flexBasis:136,flexGrow:1 },
  detailBox: {
    backgroundColor: COLORS.canvas,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
    gap: 2,
  },
  ledgerRow: { gap: 2 },
  actionRow: { flexDirection: 'row', flexWrap:'wrap', gap: SPACING.sm },
  flexBtn: { flexGrow:1, minWidth:112 },
});
