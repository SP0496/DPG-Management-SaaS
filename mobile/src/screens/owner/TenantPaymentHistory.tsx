import React, { useEffect, useState } from 'react';
import { FlatList, Text } from 'react-native';
import { pgApi } from '../../api/pgApi';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { ErrorBanner } from '../../components/ErrorBanner';
import { LoadingView } from '../../components/LoadingView';
import { TYPOGRAPHY } from '../../theme/tokens';
import type { RentLedgerEntry } from '../../types/domain';
import { formatDateShort } from '../../utils/displayFormatters';
import { DetailRow } from './OwnerDetail';
import { currency } from './money';

type Props = {
  propertyId: string;
  residentId: string;
  invoiceId?: string;
  listHeader?: React.ReactElement;
  onReceipt?: (paymentId: string) => void;
};

// The global ledger may be filtered or incomplete when opened from a tenant or invoice.
export const TenantPaymentHistory = React.memo(function TenantPaymentHistory({propertyId, residentId, invoiceId, onReceipt, listHeader}: Props) {
  const [rows, setRows] = useState<RentLedgerEntry[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setRows(undefined);
    setFailed(false);
    pgApi.getRentLedger({propertyId, residentId}).then(entries => {
      if (!active) return;
      setRows(entries.filter(entry => entry.propertyId === propertyId && entry.residentId === residentId
        && (!invoiceId || entry.invoiceId === invoiceId))
        .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [propertyId, residentId, invoiceId, attempt]);

  const renderEntry = (entry: RentLedgerEntry) => (
    <AppCard key={entry.id} style={{gap: 8}}>
      <Text style={TYPOGRAPHY.h3}>{entry.invoiceNumber}</Text>
      <DetailRow label={formatDateShort(entry.paymentDate)} value={currency(entry.amountPaise)} />
      <DetailRow label={entry.paymentMethod.replace(/_/g, ' ')} value={entry.status.replace(/_/g, ' ')} />
      {entry.referenceNumber && <DetailRow label="Reference" value={entry.referenceNumber} />}
      {entry.receiptNumber && <DetailRow label="Receipt" value={entry.receiptNumber} />}
      {onReceipt && entry.status === 'CONFIRMED' && entry.paymentId && (
        <AppButton label="Payment Details" variant="outline" onPress={() => onReceipt(entry.paymentId!)} />
      )}
    </AppCard>
  );
  const placeholder = failed
    ? <ErrorBanner message="Unable to load payment history." onRetry={() => setAttempt(n => n + 1)} />
    : !rows ? <LoadingView message="Loading payment history…" />
    : <Text style={TYPOGRAPHY.body}>No payment records found.</Text>;

  // Only use a virtualized list when the detail owns the scrolling surface.
  if (listHeader) {
    return <FlatList
      data={rows ?? []}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={placeholder}
      keyExtractor={entry => entry.id}
      contentContainerStyle={{gap: 12}}
      renderItem={({item}) => renderEntry(item)}
    />;
  }
  return rows?.length ? <>{rows.map(renderEntry)}</> : placeholder;
});
