import React, { useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { usePropertyRecords } from './usePropertyRecords';
import { pgApi } from '../../api/pgApi';
import { ErrorBanner } from '../../components/ErrorBanner';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { FilterChips } from '../../components/FilterChips';
import { usePortalData } from '../../context/PortalDataContext';
import { TYPOGRAPHY as type } from '../../theme/tokens';
import { COLORS } from '../../theme/colors';
import { BookingItem, StayDetails } from '../../types/domain';
import { formatDateShort as date, formatINR } from '../../utils/displayFormatters';
import { downloadAndReportReceiptPdf, formatPdfActionFeedback } from '../../utils/pdfDownloader';
import { currency } from './money';

export const styles = StyleSheet.create({
  card: { gap: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  figure: { ...type.bodyMedium, fontVariant: ['tabular-nums'], textAlign: 'right', flexShrink: 1 },
  line: { backgroundColor: COLORS.navyBorder, height: 1 },
  warning: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', gap: 8 },
  link: { ...type.bodyMedium, color: '#463ED1' },
});

export function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={[type.body, { color: COLORS.midnightNavyMuted, flexShrink: 1 }]}>{label}</Text>
      <Text selectable style={styles.figure}>
        {children}
      </Text>
    </View>
  );
}

export function StayFinances({ booking: b, stay: d }: { booking: BookingItem; stay: StayDetails }) {
  const {
    invoices: pageInvoices = [],
    payments: pagePayments = [],
    paymentsMeta,
    invoicesMeta,
    selectedProperty,
  } = usePortalData();
  const [filter, setFilter] = useState('All');
  const [show, setShow] = useState(b.status === 'ACTIVE' || b.status === 'CHECKED_OUT');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const invoicePages = usePropertyRecords(b.propertyId, pageInvoices, invoicesMeta, pgApi.searchInvoices);
  const paymentPages = usePropertyRecords(b.propertyId, pagePayments, paymentsMeta, pgApi.searchPayments);
  const bills = invoicePages.records
    .filter(
      (i) => i.bookingId === b.id && i.propertyId === b.propertyId && i.residentId === b.residentId
    )
    .sort((a, c) => c.billingMonth.localeCompare(a.billingMonth));
  const transactions = paymentPages.records
    .filter((p) => p.residentId === b.residentId && bills.some((i) => i.id === p.invoiceId))
    .sort((a, c) => c.paidAt.localeCompare(a.paidAt));
  const latest = transactions.find((p) => p.status === 'COMPLETED');
  const outstanding = bills.filter(
    (i) => i.status !== 'CANCELLED' && i.status !== 'DRAFT' && i.balanceDue > 0
  );
  const pending = b.status === 'PENDING';
  return (
    <>
      <AppCard style={styles.card}>
        <Text style={type.h3}>{pending ? 'Pro-Rated Rent Calculation' : 'Agreed Stay Terms'}</Text>
        <Detail label="Monthly Rent">{formatINR(b.agreedMonthlyRent)}</Detail>
        {d.originalRentPaise != null && (
          <Detail label="Original Monthly Rent">{currency(d.originalRentPaise)}</Detail>
        )}
        <Detail label="Joining Policy">
          {d.includeJoiningDay ? 'Include' : 'Exclude'} Joining Date
        </Detail>
        <Detail label="Pro-Rated Joining Rent">{currency(d.joiningRentPaise)}</Detail>
        <View style={styles.line} />
        <Detail label="Security Deposit">{currency(d.depositPaise)}</Detail>
        <Detail label="Refundable Deposit Included">
          {currency(d.refundableDepositPaise ?? d.depositPaise)}
        </Detail>
        <Detail label="Deposit Status">{b.depositStatus}</Detail>
        {pending && (
          <Detail label="Total Payable">{currency(d.joiningRentPaise + d.depositPaise)}</Detail>
        )}
        {d.joiningReference && !pending && (
          <>
            <View style={styles.line} />
            <Text style={type.h3}>Joining Payment Record</Text>
            <Detail label="Joining date">{date(b.checkInDate)}</Detail>
            <Detail label="Total paid at joining">{currency(d.joiningRentPaise + d.depositPaise)}</Detail>
            <Detail label="Joining Reference">{d.joiningReference}</Detail>
            <Detail label="Payment Method">{d.joiningMethod?.replace(/_/g, ' ') ?? '—'}</Detail>
            <Text style={type.caption}>Rent receipts cover rent only. The deposit is recorded separately.</Text>
          </>
        )}
        {selectedProperty?.defaultBillingDay && (
          <Text style={type.caption}>
            Monthly billing day · {selectedProperty.defaultBillingDay}. The joining deposit is
            separate from monthly rent.
          </Text>
        )}
      </AppCard>
      {!pending && (
        <AppCard style={styles.card}>
          <Text style={type.h3}>Financial Summary</Text>
          <Text style={type.label}>Outstanding Rent</Text>
          {outstanding.length ? (
            outstanding.map((i) => (
              <Detail key={i.id} label={i.invoiceNumber + ' · Due ' + date(i.dueDate)}>
                {formatINR(i.balanceDue)}
              </Detail>
            ))
          ) : (
            <Text style={type.caption}>No outstanding invoices in loaded records.</Text>
          )}
          {latest && (
            <Detail label={'Last payment shown · ' + date(latest.paidAt)}>
              {formatINR(latest.amount)}
            </Detail>
          )}
          <Text style={type.caption}>
            Rent invoices are tracked separately. Do not duplicate charges in settlement deductions.
          </Text>
          <AppButton
            variant="outline"
            label={show ? 'Hide Payment History' : 'Payment History'}
            onPress={() => setShow(!show)}
          />
          {show && (
            <>
              <FilterChips branded
                options={['All', 'Rent', 'Deposit', 'Refunds'].map((value) => ({
                  value,
                  label: value,
                }))}
                selectedValue={filter}
                onSelect={setFilter}
              />
              {(filter === 'All' || filter === 'Rent') && (
                <>
                  <Text style={type.h3}>Rent Schedule & History</Text>
                  {bills.map((i) => (
                    <View key={i.id} style={{ gap: 4 }}>
                      <Detail label={i.invoiceNumber}>{formatINR(i.totalAmount)}</Detail>
                      <Text style={type.caption}>
                        {date(i.billingMonth)} · {i.prorated ? 'Pro-rated · ' : ''}
                        {i.status.replace(/_/g, ' ')}
                      </Text>
                      <Detail label={'Due ' + date(i.dueDate)}>{formatINR(i.balanceDue)}</Detail>
                      <View style={styles.line} />
                    </View>
                  ))}
                  {!bills.length && (
                    <Text style={type.caption}>No rent invoices loaded for this stay.</Text>
                  )}
                  {transactions.map((p) => (
                    <View key={p.id} style={{ gap: 4 }}>
                      <Detail label={date(p.paidAt) + ' · ' + p.paymentMethod.replace(/_/g, ' ')}>
                        {formatINR(p.amount)}
                      </Detail>
                      <Text selectable style={type.caption}>
                        {p.status} · {p.referenceNumber || 'No reference'}
                      </Text>
                      {p.status === 'COMPLETED' && (
                        <AppButton
                          disabled={busy}
                          label="View Receipt"
                          variant="outline"
                          onPress={async () => {
                            if (busy) return;
                            setBusy(true);
                            try {
                              const result = await downloadAndReportReceiptPdf({
                                paymentId: p.id,
                                receiptNumber: p.referenceNumber || p.id,
                                inline: true,
                                action: 'VIEW',
                              });
                              setFeedback(formatPdfActionFeedback('receipt', result));
                            } catch {
                              setFeedback('Receipt unavailable. Try again.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                        />
                      )}
                    </View>
                  ))}
                </>
              )}
              {(filter === 'All' || filter === 'Deposit') && (
                <Detail label={'Security Deposit · ' + b.depositStatus}>
                  {currency(d.depositPaise)}
                </Detail>
              )}
              {(filter === 'All' || filter === 'Refunds') &&
                (d.refundReference ? (
                  <Detail label={'Refund · ' + d.refundReference}>{currency(d.refundPaise)}</Detail>
                ) : (
                  <Text style={type.caption}>No recorded refund reference.</Text>
                ))}
            </>
          )}
          {(invoicePages.loading || paymentPages.loading) && <Text style={type.caption}>Loading remaining records…</Text>}
          {(invoicePages.failed || paymentPages.failed) && (
            <ErrorBanner message="Some records could not be loaded." onRetry={() => {
              if (invoicePages.failed) invoicePages.retry();
              if (paymentPages.failed) paymentPages.retry();
            }} />
          )}
          {!!feedback && (
            <Text accessibilityLiveRegion="polite" style={type.body}>
              {feedback}
            </Text>
          )}
        </AppCard>
      )}
    </>
  );
}

export function StayLog({ stay, booking }: { stay: StayDetails; booking: BookingItem }) {
  if (!stay.history?.length && !stay.notes && !stay.ownerInitiated) return null;
  return (
    <AppCard style={styles.card}>
      <Text style={type.h3}>
        {stay.ownerInitiated ? 'Removal Notification & Log' : 'Stay History'}
      </Text>
      {stay.ownerInitiated && <>
        <Text style={type.label}>Removal notice summary</Text>
        <Detail label="Property">{stay.accommodation?.propertyName ?? '—'}</Detail>
        {booking.expectedCheckOutDate && <Detail label="Scheduled departure">{date(booking.expectedCheckOutDate)}</Detail>}
        {booking.status === 'NOTICE_GIVEN' && <Text style={type.body}>The bed remains occupied until physical checkout.</Text>}
      </>}
      {!!stay.notes && <Text style={type.body}>{stay.notes}</Text>}
      {stay.history?.map((entry, i) => (
        <View
          key={i}
          style={{ borderLeftWidth: 3, borderLeftColor: COLORS.brand, paddingLeft: 12, gap: 4 }}
        >
          <Text style={type.bodyMedium}>{entry.event}</Text>
          <Text style={type.caption}>
            {new Date(entry.recordedAt).toLocaleString('en-IN')}
            {entry.date ? ' · Effective ' + date(entry.date) : ''}
          </Text>
        </View>
      ))}
      {stay.ownerInitiated && (
        <Text style={type.caption}>Notification delivery status is unavailable.</Text>
      )}
    </AppCard>
  );
}

export function RoomPreview({
  vacancies,
  open,
}: {
  vacancies: BookingItem[];
  open: (id: string) => void;
}) {
  const { rooms, ownerBeds, selectedProperty, dashboardStats, roomsMeta, fetchRooms } =
    usePortalData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scoped = rooms.filter((room) => room.propertyId === selectedProperty?.id);
  return (
    <>
      <AppCard style={styles.card}>
        <Text style={type.h3}>Current Availability</Text>
        <Detail label="Occupied">{dashboardStats?.occupiedBeds ?? '—'}</Detail>
        <Detail label="Vacant">{dashboardStats?.vacantBeds ?? '—'}</Detail>
        <Detail label="Maintenance">{dashboardStats?.maintenanceBeds ?? '—'}</Detail>
        <View style={styles.line} />
        <Text style={type.h3}>Potential Future Availability</Text>
        <Detail label="Approved departures">+{vacancies.length} {vacancies.length === 1 ? 'bed' : 'beds'}</Detail>
        <Text style={type.caption}>
          Expected vacancies depend on completed checkout. New assignments and maintenance can
          change availability.
        </Text>
      </AppCard>
      <Text style={type.h2}>Room-Level Preview</Text>
      {!scoped.length && <Text style={type.caption}>No rooms loaded for this property.</Text>}
      {scoped.map((room) => (
        <AppCard key={room.id} style={styles.card}>
          <Detail label={'Room ' + room.roomNumber}>
            {room.sharingType.replace(/_/g, ' ')} · Floor {room.floorNumber}
          </Detail>
          {ownerBeds
            .filter((bed) => bed.roomId === room.id && bed.propertyId === room.propertyId)
            .map((bed) => {
              const move = vacancies.find((b) => b.bedId === bed.id);
              return (
                <View key={bed.id} style={{ gap: 4 }}>
                  <Detail label={bed.bedCode}>{bed.status}</Detail>
                  {move && (
                    <AppButton
                      variant="outline"
                      label={'Vacating ' + date(move.expectedCheckOutDate)}
                      onPress={() => open(move.id)}
                    />
                  )}
                </View>
              );
            })}
        </AppCard>
      ))}
      {!!error && <Text style={type.body}>{error}</Text>}
      {roomsMeta?.hasNext && (
        <AppButton
          label="Load More Rooms"
          loading={busy}
          variant="outline"
          onPress={async () => {
            if (busy) return;
            setBusy(true);
            setError('');
            try {
              await fetchRooms({
                propertyId: selectedProperty?.id,
                page: roomsMeta.page + 1,
                append: true,
              });
            } catch {
              setError('Could not load rooms. Try again.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </>
  );
}
