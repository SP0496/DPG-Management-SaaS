import TriangleAlert from 'lucide-react-native/icons/triangle-alert';
import Clock from 'lucide-react-native/icons/clock';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import ClipboardCheck from 'lucide-react-native/icons/clipboard-check';
import PackageOpen from 'lucide-react-native/icons/package-open';
import KeyRound from 'lucide-react-native/icons/key-round';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import CalendarClock from 'lucide-react-native/icons/calendar-clock';
import Calculator from 'lucide-react-native/icons/calculator';
import Building2 from 'lucide-react-native/icons/building-2';
import Send from 'lucide-react-native/icons/send';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ResidentStackParamList } from '../../navigation/ResidentNavigator';
import { pgApi } from '../../api/pgApi';
import { BookingItem, StayDetails } from '../../types/domain';
import { usePortalData } from '../../context/PortalDataContext';
import { formatDateShort as date } from '../../utils/displayFormatters';
import { ReceiptHeading, Page, Button, Link, Item, InfoBox, Badge, Pair, Sheet, Field, colors, money, t, useCompactLayout } from './TenantUI';
import { KycDetails, PersonalInfo } from './ResidentProfileScreen';

function paise(value: number) {
  if (!Number.isSafeInteger(value)) return '—';
  const digits = String(Math.abs(value)).padStart(3, '0');
  return (
    (value < 0 ? '−' : '') +
    '₹' +
    Number(digits.slice(0, -2)).toLocaleString('en-IN') +
    '.' +
    digits.slice(-2)
  );
}

export function StayScreen({
  route,
  navigation,
}: NativeStackScreenProps<ResidentStackParamList, 'Stay'>) {
  const { bookingId, view } = route.params;
  const { bookings, assignedRoom, residentProfile, refreshAll, refreshing, loading } =
    usePortalData();
  const [confirming, setConfirming] = useState(false);
  const [details, setDetails] = useState<StayDetails>();
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState<'edit' | 'kyc' | 'receipt' | 'joiningReceipt' | 'instructions'>();
  const [justSubmittedNotice, setJustSubmittedNotice] = useState(false);
  const compact = useCompactLayout();
  const booking = bookings.find((b) => b.id === bookingId);
  const r = assignedRoom?.bookingId === bookingId ? assignedRoom : null;
  useEffect(() => {
    let mounted = true;
    if (!refreshing && !loading) {
      setDetails(undefined);
      setError('');
      pgApi
        .getStay(bookingId)
        .then((d) => {
          if (mounted) setDetails(d);
        })
        .catch((e) => {
          if (mounted) setError(e instanceof Error ? e.message : 'Could not load your stay.');
        });
    }
    return () => {
      mounted = false;
    };
  }, [bookingId, refreshing, loading, booking?.status]);
  if (error || !booking || details?.bookingId !== bookingId)
    return (
      <Page>
        {error || !booking ? (
          <>
            <Text style={t.muted}>
              {error || 'This stay is unavailable. Check your stay records.'}
            </Text>
            <Button onPress={refreshAll}>Retry</Button>
          </>
        ) : (
          <ActivityIndicator accessibilityLabel="Loading stay" color={colors.primary} />
        )}
      </Page>
    );
  const d = details;
  const closed = booking.status === 'CHECKED_OUT';
  const reserved = booking.status === 'PENDING';
  const [year, month, joined] = booking.checkInDate.split('-').map(Number);
  const monthDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const chargedDays = monthDays - joined + (d.includeJoiningDay ? 1 : 0);
  const paid = booking.depositStatus === 'PAID';
  const confirmed = !!d.refundReference;
  const status = closed
    ? 'Completed Stay'
    : reserved
      ? 'Reserved'
      : booking.status === 'ACTIVE'
        ? 'Active Stay'
        : booking.status.replace('_', ' ');
  const accommodation = (
    <View style={t.card}>
      <View style={compact ? { gap: 10, alignItems: 'flex-start' } : t.row}>
        <View style={[t.row, { justifyContent: 'flex-start', flex: compact ? undefined : 1, minWidth: 0 }]}>
          <View style={t.icon}><Building2 color={colors.link} size={20} /></View>
          <Text style={[t.title, { flexShrink: 1, minWidth: 0 }]}>{r?.propertyName ?? d.accommodation?.propertyName ?? 'Stay Details'}</Text>
        </View>
        <Badge>{status}</Badge>
      </View>
      {r && (
        <>
          <Text style={t.muted}>{r.propertyAddress}</Text>
          <Pair label="Room & Bed">
            Room {r.roomNumber} · Bed {r.bedNumber}
          </Pair>
          <Pair label="Room Type">{r.roomType}</Pair>
        </>
      )}
      {!r && d.accommodation && (
        <Pair label="Room & Bed">
          Room {d.accommodation.roomNumber} · Bed {d.accommodation.bedCode}
        </Pair>
      )}
      <Pair label={reserved ? 'Planned Joining Date' : 'Joined On'}>
        {date(booking.checkInDate)}
      </Pair>
      {closed && (
        <Pair label="Actual Departure (Confirmed)">{date(booking.actualCheckOutDate)}</Pair>
      )}
    </View>
  );
  const deposit = (
    <View style={t.card}>
      <View style={t.row}>
        <View style={t.col}>
          <Text style={t.small}>
            {view === 'Deposit' ? 'Remaining Refundable Balance' : 'Security Deposit'}
          </Text>
          <Text style={[t.amount, paid && { color: colors.success }]}>
            {paise(
              view === 'Deposit' && Number.isSafeInteger(d.refundableDepositPaise)
                ? d.refundableDepositPaise
                : d.depositPaise
            )}
          </Text>
        </View>
        <Badge tone={paid ? 'good' : 'info'}>{booking.depositStatus.replace(/_/g, ' ')}</Badge>
      </View>
      <View style={t.line} />
      <Pair label="Original Security Deposit">{paise(d.depositPaise)}</Pair>
      <Pair label="Agreed Refundable Deposit" tone={paid ? 'good' : undefined}>
        {paise(d.refundableDepositPaise)}
      </Pair>
      {d.joiningReference && <Pair label="Joining Reference">{d.joiningReference}</Pair>}
      {confirmed && <Pair label="Refund Recorded" tone="good">{paise(d.refundPaise)}</Pair>}
      {view !== 'Deposit' && (
        <View style={t.inset}>
          <Text style={t.small}>Your agreed refundable amount is the basis for final settlement.</Text>
        </View>
      )}
    </View>
  );
  const footer =
    view === 'Deposit' ? (
      <Button onPress={() => navigation.push('Stay', { bookingId, view: 'Settlement' })}>
        View Settlement Details
      </Button>
    ) : view === 'Notice' && !closed && booking.status === 'NOTICE_GIVEN' ? (
      justSubmittedNotice ? (
        <Button onPress={() => setJustSubmittedNotice(false)}>
          Track Move-Out Status
        </Button>
      ) : (
        <Button onPress={() => setSheet('instructions')}>
          View Checkout Instructions
        </Button>
      )
    ) : (view === 'Settlement' || view === 'History' || (closed && view === 'Notice')) &&
      closed &&
      confirmed ? (
      <Button onPress={() => setSheet('receipt')}>View Refund Receipt</Button>
    ) : view === 'Agreement' && !reserved ? (
      <Button onPress={() => navigation.navigate('ResidentTabs', { screen: 'MyPayments' })}>
        View Payments
      </Button>
    ) : undefined;
  return (
    <Page footer={footer}>
      {accommodation}
      {view === 'Agreement' && (
        <>
          {reserved && (
            <View style={t.card}>
              <Text style={t.title}>Continue Registration</Text>
              <Item onPress={() => setSheet('edit')}>Personal Information</Item>
              <Item onPress={() => setSheet('kyc')}>
                {residentProfile?.kycVerified ? 'KYC Verified' : 'KYC Verification'}
              </Item>
            </View>
          )}
          <View style={t.card}>
            <Text style={t.heading}>Review Your Agreement</Text>
            <Pair label="Agreed Monthly Rent">
              {d.originalRentPaise == null ? money(booking.agreedMonthlyRent) : paise(d.originalRentPaise)}
            </Pair>
            {r?.defaultBillingDay != null && (
              <Pair label="Monthly Rent Due Date">Day {r.defaultBillingDay}</Pair>
            )}
          </View>
          {deposit}
          <View style={t.card}>
            <View style={[t.row, { justifyContent: 'flex-start' }]}>
              <Calculator size={20} color={colors.primary} />
              <Text style={t.title}>Pro-Rated Rent Breakdown</Text>
            </View>
            <Pair label="Joining Date">{d.includeJoiningDay ? 'Included' : 'Excluded'}</Pair>
            <Pair label="Chargeable Days">
              {chargedDays} of {monthDays}
            </Pair>
            <Pair label="Joining Month Rent">{paise(d.joiningRentPaise)}</Pair>
            <Pair label="Security Deposit">{paise(d.depositPaise)}</Pair>
            <View style={t.line} />
            <View style={t.row}>
              <Text style={t.title}>Joining Payment</Text>
              <Text style={[t.subheading, { color: colors.link }]}>{paise(d.joiningRentPaise + d.depositPaise)}</Text>
            </View>
            {reserved && !d.joiningConfirmed && (
              <>
                <Text style={t.muted}>
                  Check the date and amounts above. Contact your owner if they need to change.
                </Text>
                <Button disabled={confirming} onPress={async () => {
                  if (confirming) return;
                  setConfirming(true);
                  try {
                    setDetails(await pgApi.confirmJoining(bookingId, {
                      checkInDate: booking.checkInDate, joiningRentPaise: d.joiningRentPaise,
                      depositPaise: d.depositPaise, refundableDepositPaise: d.refundableDepositPaise,
                    }));
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Could not confirm your joining date.');
                  } finally {
                    setConfirming(false);
                  }
                }}>
                  {confirming ? 'Confirming…' : 'Confirm Joining Date & Amounts'}
                </Button>
              </>
            )}
            {reserved && d.joiningConfirmed && (
              <Text style={t.muted}>
                Your bed is reserved pending owner confirmation of your joining payment. Contact the
                property owner for date changes or payment instructions.
              </Text>
            )}
          </View>
          {d.joiningReference && (
            <Button secondary onPress={() => setSheet('joiningReceipt')}>
              View Joining Receipt
            </Button>
          )}
          {reserved && (
            <Button onPress={() => navigation.navigate('ResidentTabs', { screen: 'MyPayments' })}>
              View Payments
            </Button>
          )}
        </>
      )}
      {view === 'Deposit' && (
        <>
          {deposit}
          <InfoBox>
            The refundable deposit agreed at the time of joining is used as the basis for your final settlement.
          </InfoBox>
        </>
      )}
      {view === 'Notice' &&
        !closed &&
        (booking.status === 'ACTIVE' ? (
          <NoticeForm
            booking={booking}
            policy={d.accommodation}
            residentName={residentProfile?.fullName}
            refundableDepositPaise={d.refundableDepositPaise}
            onSubmitted={() => setJustSubmittedNotice(true)}
          />
        ) : booking.status === 'NOTICE_GIVEN' ? (
          justSubmittedNotice ? (
            <View style={[t.card, t.center, { paddingVertical: 24 }]}>
              <View
                style={[
                  t.icon,
                  { width: 56, height: 56, borderRadius: 28, backgroundColor: '#ECFDF5' },
                ]}
              >
                <Send size={24} color={colors.success} />
              </View>
              <Badge tone="wait">Under Review</Badge>
              <Text style={[t.heading, { textAlign: 'center' }]}>Move-Out Request Sent</Text>
              <Text style={[t.muted, { textAlign: 'center' }]}>
                Your move-out request has been submitted and is awaiting owner review. Your bed remains assigned until the owner confirms physical checkout.
              </Text>
              <View style={[t.line, { width: '100%', marginVertical: 4 }]} />
              <View style={{ width: '100%', gap: 8 }}>
                {d.noticeSubmittedDate && (
                  <Pair label="Submission Date">{date(d.noticeSubmittedDate)}</Pair>
                )}
                <Pair label="Requested Departure">{date(booking.expectedCheckOutDate)}</Pair>
                <Pair label="Owner Review Status" tone="wait">
                  Awaiting Review
                </Pair>
              </View>
            </View>
          ) : (
            <View style={t.card}>
              <View style={t.row}>
                <Text style={t.title}>
                  {d.ownerInitiated ? 'Owner-Initiated Removal' : 'Move-Out Timeline'}
                </Text>
                <Badge tone={d.noticeApproved ? 'good' : 'wait'}>
                  {d.noticeApproved ? 'Accepted' : 'Under Review'}
                </Badge>
              </View>
              {d.ownerInitiated && (
                <View style={[t.inset, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
                  <Text style={[t.small, { color: '#991B1B', fontFamily: 'InterSemiBold' }]}>
                    Initiated by your property owner
                  </Text>
                </View>
              )}
              <View style={t.line} />
              <Pair label={d.noticeApproved ? 'Scheduled Departure Date' : 'Requested Departure'}>
                {date(booking.expectedCheckOutDate)}
              </Pair>
              {d.noticeSubmittedDate && (
                <Pair label="Notice Submitted">{date(d.noticeSubmittedDate)}</Pair>
              )}
              {d.notes && (
                <>
                  <View style={t.line} />
                  <Text style={t.body}>{d.notes}</Text>
                </>
              )}
              <InfoBox>
                Your bed remains assigned until the owner confirms physical checkout.
              </InfoBox>
            </View>
          )
        ) : (
          <Text style={t.muted}>Notice is available during an active stay.</Text>
        ))}
      {(view === 'Settlement' || view === 'History' || (closed && view === 'Notice')) && (
        <>
          {deposit}
          {!closed ? (
            <Text style={t.muted}>
              Security deposit settlement begins after actual checkout is confirmed by the owner.
            </Text>
          ) : (
            <View style={t.card}>
              <View style={t.center}>
                {d.settlementCreditReference || confirmed ? <CircleCheck color={colors.success} size={32} /> :
                  d.additionalDuePaise > 0 ? <TriangleAlert color={colors.negative} size={32} /> : <Clock color={colors.warning} size={32} />}
                <Text style={[t.heading, { textAlign: 'center' }]}>
                  {d.settlementCreditReference ? 'Settlement Completed' : d.additionalDuePaise > 0
                    ? 'Additional Amount Due'
                    : confirmed
                      ? 'Refund Confirmed'
                      : d.refundPaise > 0
                        ? 'Refund Pending'
                        : d.settled
                          ? 'Settlement Recorded'
                          : 'Settlement Review'}
                </Text>
              </View>
              <View style={t.line} />
              <Text style={t.title}>Obligations & Deductions</Text>
              {d.deductions.map((line, index) => (
                <View key={index} style={t.inset}>
                  <Pair label={line.reason}>{paise(line.amountPaise)}</Pair>
                </View>
              ))}
              <View style={t.line} />
              <View style={[t.row, { flexWrap: 'wrap' }]}>
                <Text style={t.title}>Final Refund Amount</Text>
                <Text style={[t.subheading, { color: colors.success }]}>{paise(d.refundPaise)}</Text>
              </View>
              <Pair label={d.settlementCreditReference ? 'Additional Amount Paid' : 'Additional Amount Payable'}>
                {paise(d.additionalDuePaise)}
              </Pair>
              {d.settlementCreditReference && (
                <Pair label="Payment Reference">{d.settlementCreditReference}</Pair>
              )}
              {d.notes && <Text style={t.muted}>{d.notes}</Text>}
              {d.additionalDuePaise > 0 && !d.settlementCreditReference && (
                <Text style={t.muted}>Contact your owner to settle this amount separately from rent.</Text>
              )}
            </View>
          )}
        </>
      )}
      {!!d.history?.length && (
        <View style={t.card}>
          <Text style={t.title}>Stay History</Text>
          {d.history.map((entry, index) => (
            <View key={index} style={[t.row, { alignItems: 'flex-start' }]}>
              <CircleCheck color={colors.success} size={18} />
              <View style={t.col}>
                <Text style={t.value}>{entry.event}</Text>
                <Text style={t.small}>{date(entry.date ?? entry.recordedAt.slice(0, 10))}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
      <Link onPress={refreshAll}>Refresh Status</Link>
      {sheet === 'edit' && <PersonalInfo close={() => setSheet(undefined)} />}
      {sheet === 'kyc' && <KycDetails close={() => setSheet(undefined)} />}
      {sheet === 'instructions' && (
        <Sheet title="Checkout Instructions" close={() => setSheet(undefined)}>
          <View style={t.card}>
            <Pair label="Planned Departure">{date(booking.expectedCheckOutDate)}</Pair>
            <Text style={t.title}>Checkout Preparation</Text>
            {([
              [KeyRound, 'Return room keys, wardrobe keys and access cards to your PG owner.'],
              [PackageOpen, 'Clear your bed and wardrobe before room inspection.'],
              [ClipboardCheck, 'Complete the final inspection with your property owner and review the settlement breakdown.'],
            ] as const).map(([Icon, label]) => (
              <View key={label} style={[t.row, { alignItems: 'flex-start' }]}>
                <Icon size={20} color={colors.link} />
                <Text style={[t.body, t.col]}>{label}</Text>
              </View>
            ))}
          </View>
        </Sheet>
      )}
      {sheet === 'joiningReceipt' && d.joiningReference && (
        <Sheet
          title="Joining Receipt"
          close={() => setSheet(undefined)}
          headerRight={<Badge tone="good">Verified</Badge>}
        >
          <View style={t.card}>
            <View style={t.row}>
              <ReceiptHeading title="GrihaSutra" />
              <Text selectable style={[t.mono, { color: colors.muted }]}>
                {d.joiningReference}
              </Text>
            </View>
            <View style={t.line} />
            <Pair label="Tenant">{residentProfile?.fullName}</Pair>
            <Pair label="Accommodation">
              {(r?.propertyName ?? d.accommodation?.propertyName ?? 'PG') +
                ' · ' +
                (r?.roomNumber ?? d.accommodation?.roomNumber ?? '—') +
                ' · Bed ' +
                (r?.bedNumber ?? d.accommodation?.bedCode ?? '—')}
            </Pair>
            <View style={t.line} />
            <Pair label="Joining Month Rent">{paise(d.joiningRentPaise)}</Pair>
            <Pair label="Security Deposit">{paise(d.depositPaise)}</Pair>
            <View style={t.line} />
            <View style={t.row}>
              <Text style={t.title}>Total Paid</Text>
              <Text style={[t.subheading, { color: colors.link }]}>
                {paise(d.joiningRentPaise + d.depositPaise)}
              </Text>
            </View>
            <View style={t.line} />
            {d.joiningMethod && (
              <Pair label="Payment Method">{d.joiningMethod.replace(/_/g, ' ')}</Pair>
            )}
            <Pair label="Transaction Reference">{d.joiningReference}</Pair>
            <Pair label="Joined On">{date(booking.checkInDate)}</Pair>
          </View>
        </Sheet>
      )}
      {sheet === 'receipt' && confirmed && (
        <Sheet title="Refund Receipt" close={() => setSheet(undefined)}>
          <View style={t.card}>
            <ReceiptHeading title="GrihaSutra Deposit Refund Receipt" />
            <View style={t.line} />
            <Pair label="Tenant">{residentProfile?.fullName}</Pair>
            <Pair label="Refund Amount">{paise(d.refundPaise)}</Pair>
            <Pair label="Transaction Reference">{d.refundReference}</Pair>
            <Pair label="Booking Reference">{booking.id}</Pair>
          </View>
        </Sheet>
      )}
    </Page>
  );
}

const LEAVE_REASON_PRESETS = [
  'Relocating for work',
  'Studies / Course completed',
  'Moving to family home',
  'Shifting to another PG',
  'Other',
] as const;

function NoticeForm({
  booking,
  policy,
  residentName,
  refundableDepositPaise,
  onSubmitted,
}: {
  booking: BookingItem;
  policy: StayDetails['accommodation'];
  residentName?: string | null;
  refundableDepositPaise: number;
  onSubmitted: () => void;
}) {
  const { giveBookingNotice, mutating } = usePortalData();
  const [departure, setDeparture] = useState('');
  const [reason, setReason] = useState('');
  const [reasonMenuOpen, setReasonMenuOpen] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState(false);
  function preview() {
    const when = new Date(departure + 'T00:00:00Z');
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(departure) ||
      Number.isNaN(when.valueOf()) ||
      when.toISOString().slice(0, 10) !== departure ||
      departure < today ||
      departure < booking.checkInDate
    ) {
      setError('Choose a valid departure date on or after today.');
      return;
    }
    if (!reason.trim()) {
      setError('Enter a reason for leaving.');
      return;
    }
    setError('');
    setReview(true);
  }
  async function submit() {
    try {
      await giveBookingNotice(booking.id, {
        expectedCheckOutDate: departure,
        notes: reason.trim(),
      });
      onSubmitted();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to send your request.');
    }
  }
  const daysNotice = (() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(departure)) return null;
    const target = new Date(departure + 'T00:00:00Z');
    if (Number.isNaN(target.valueOf())) return null;
    const todayIso = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    const today = new Date(todayIso + 'T00:00:00Z');
    return Math.round((target.getTime() - today.getTime()) / 86_400_000);
  })();
  const requiredDays = policy?.noticePeriodDays ?? 30;
  return (
    <View style={t.list}>
      {review ? (
        <>
          <View style={t.card}>
            <View style={t.row}>
              <Text style={t.heading}>Notice Summary</Text>
              <Badge tone={daysNotice != null && daysNotice >= requiredDays ? 'good' : 'wait'}>
                {daysNotice != null && daysNotice >= requiredDays ? 'On-Time' : 'Owner Review'}
              </Badge>
            </View>
            <View style={t.line} />
            {residentName ? <Pair label="Resident">{residentName}</Pair> : null}
            <Pair label="Requested Departure" tone="link">{date(departure)}</Pair>
            <Pair label="Reason">{reason}</Pair>
            {Number.isSafeInteger(refundableDepositPaise) && (
              <Pair label="Agreed Refundable Deposit" tone="good">
                {paise(refundableDepositPaise)}
              </Pair>
            )}
          </View>
          <View style={[t.inset, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
            <Text style={[t.small, { color: colors.warning, lineHeight: 18 }]}>
              Submitting a move-out notice does not end your stay or release your bed. Security deposit settlement begins after actual checkout is confirmed by the owner.
            </Text>
          </View>
          {error && <Text accessibilityRole="alert" style={[t.body, { color: colors.negative }]}>{error}</Text>}
          <Button disabled={mutating} onPress={submit}>
            Submit Notice
          </Button>
          <Button secondary onPress={() => setReview(false)}>
            Edit
          </Button>
        </>
      ) : (
        <>
          {policy && (
            <View style={t.info}>
              <View style={[t.row, { justifyContent: 'flex-start' }]}>
                <CalendarClock color={colors.link} size={20} />
                <Text style={[t.title, { color: colors.link }]}>Property Notice Policy</Text>
              </View>
              <Text style={[t.body, { color: colors.link }]}>
                Submit at least {policy.noticePeriodDays ? policy.noticePeriodDays + ' days' : 'one calendar month'} before departure and by the {policy.noticeDeadlineDay}th of the preceding month. Late notices go to your owner for review.
              </Text>
            </View>
          )}
          <View style={t.card}>
            <Text style={t.heading}>Request to Leave PG</Text>
            <Text style={t.muted}>
              Submitting a move-out notice does not end your stay or release your bed.
            </Text>
            <View style={{ gap: 6 }}>
              <Field
                value={departure}
                onChangeText={setDeparture}
                label="Requested Move-Out Date"
                placeholder="YYYY-MM-DD"
                maxLength={10}
              />
              {daysNotice != null && daysNotice >= 0 && (
                <Text
                  style={[
                    t.small,
                    { color: daysNotice >= requiredDays ? colors.success : colors.warning },
                  ]}
                >
                  {daysNotice >= requiredDays
                    ? `On-time notice (${daysNotice} days ahead)`
                    : `Short notice (${daysNotice} days ahead) — goes to owner for review`}
                </Text>
              )}
            </View>
            <View style={{ gap: 6 }}>
              <Text style={t.value}>Quick Select Reason</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Select reason for leaving"
                onPress={() => setReasonMenuOpen(!reasonMenuOpen)}
                style={[t.input, t.row, { justifyContent: 'space-between' }]}
              >
                <Text style={reason ? t.body : t.muted}>
                  {reason || 'Choose a reason…'}
                </Text>
                <ChevronDown size={18} color={colors.muted} />
              </Pressable>
              {reasonMenuOpen && (
                <View style={[t.inset, { padding: 4, gap: 2, backgroundColor: '#fff' }]}>
                  {LEAVE_REASON_PRESETS.map((preset) => (
                    <Pressable
                      key={preset}
                      accessibilityRole="button"
                      onPress={() => {
                        setReason(preset === 'Other' ? '' : preset);
                        setReasonMenuOpen(false);
                      }}
                      style={[
                        t.row,
                        {
                          minHeight: 48,
                          paddingHorizontal: 12,
                          borderRadius: 8,
                          backgroundColor: reason === preset ? colors.tint : 'transparent',
                        },
                      ]}
                    >
                      <Text style={[t.body, reason === preset && { color: colors.link, fontFamily: 'InterSemiBold' }]}>
                        {preset}
                      </Text>
                      {reason === preset && <Check size={16} color={colors.primary} />}
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
            <Field
              value={reason}
              onChangeText={setReason}
              label="Reason for Leaving"
              placeholder="Enter or customize your reason"
              multiline
              maxLength={500}
            />
            {error && <Text accessibilityRole="alert" style={[t.body, { color: colors.negative }]}>{error}</Text>}
            <Button disabled={mutating} onPress={preview}>
              Review Notice
            </Button>
          </View>
        </>
      )}
    </View>
  );
}
