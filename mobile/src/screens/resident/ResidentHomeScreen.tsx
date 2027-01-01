import CalendarClock from 'lucide-react-native/icons/calendar-clock';
import TriangleAlert from 'lucide-react-native/icons/triangle-alert';
import React, { useState } from 'react';
import { Text, View, Pressable } from 'react-native';
import BedDouble from 'lucide-react-native/icons/bed-double';
import Receipt from 'lucide-react-native/icons/receipt';
import Wallet from 'lucide-react-native/icons/wallet';
import LogOut from 'lucide-react-native/icons/log-out';
import Wrench from 'lucide-react-native/icons/wrench';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { usePortalData } from '../../context/PortalDataContext';
import { useAuth } from '../../context/AuthContext';
import { formatDateShort as date } from '../../utils/displayFormatters';
import type { InvoiceItem } from '../../types/domain';
import { PastStays } from './MyRoomScreen';
import {
  t,
  money,
  Page,
  Item,
  Pair,
  Badge,
  Link,
  Button,
  Field,
  colors,
  useTenantNav,
  useCompactLayout,
} from './TenantUI';
import { DirectCheckout } from './MyPaymentsScreen';

export function ResidentHomeScreen() {
  const { user } = useAuth();
  const nav = useTenantNav();
  const compact = useCompactLayout();
  const {
    assignedRoom,
    residentDashboard: d,
    bookings,
    announcements,
    payments,
    paymentSubmissions,
    payableInvoices,
    invoices,
    mutating,
    acceptInvitationCode,
  } = usePortalData();
  const [code, setCode] = useState('');
  const [paying, setPaying] = useState<InvoiceItem>();
  const profile = d?.profile ?? user;
  const r = assignedRoom ?? d?.assignedRoom;
  const pending = bookings.find((b) => b.status === 'PENDING');
  const bill = (payableInvoices.length ? payableInvoices : invoices).find(
    (i) => i.balanceDue > 0 && ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'].includes(i.status)
  );
  const verifying =
    bill &&
    paymentSubmissions.some((s) => s.invoiceId === bill.id && s.status === 'PENDING_VERIFICATION');
  const last = payments.find((p) => p.status === 'COMPLETED');
  const overdue = (d?.overdueInvoicesCount ?? 0) > 0 || bill?.status === 'OVERDUE';
  const latest = d?.recentAnnouncements?.length ? d.recentAnnouncements : announcements;
  const hour = new Date().getHours();
  const openRoom = () => nav.navigate('ResidentTabs', { screen: 'MyRoom' });
  const openRent = () => nav.navigate('ResidentTabs', { screen: 'MyPayments' });
  const history = () => nav.navigate('PaymentHistory');
  const complaints = () => nav.navigate('ResidentTabs', { screen: 'ResidentComplaints' });
  const paid = !bill && !!last && d?.outstandingBalance === 0;
  const rent = (
    <View style={[t.card, overdue && !verifying && { borderColor: '#DC2626' }]}>
      <View style={t.row}>
        <Text style={t.muted}>{bill ? 'Current Billing Month' : 'Rent'}</Text>
        <Badge tone={verifying ? 'wait' : overdue ? 'bad' : bill ? 'wait' : paid ? 'good' : 'info'}>
          {verifying
            ? 'Verification Pending'
            : overdue
              ? 'Rent Overdue'
              : bill
                ? 'Rent Due'
                : last && d?.outstandingBalance === 0
                  ? 'Rent Paid'
                  : 'Account Summary'}
        </Badge>
      </View>
      {bill && (
        <Text style={t.title}>
          {new Date(bill.billingMonth).toLocaleDateString('en-IN', {
            month: 'long',
            year: 'numeric',
          })}
        </Text>
      )}
      <Text style={[t.amount, overdue && !verifying && { color: colors.negative }]}>{money(bill?.balanceDue ?? d?.outstandingBalance)}</Text>
      <View style={t.row}>
        <Text style={t.muted}>
          {bill
            ? (overdue ? 'Was due on ' : 'Due by ') + date(bill.dueDate)
            : d?.outstandingBalance === 0
              ? 'No outstanding rent'
              : 'Outstanding balance'}
        </Text>
        <Link onPress={openRent}>Rent details</Link>
      </View>
      {last && <Pair label={'Last payment · ' + date(last.paidAt)}>{money(last.amount)}</Pair>}
      {paid && <Button secondary onPress={history}>View Receipt</Button>}
      {bill && (
        <Button
          icon={<Wallet size={18} color="#fff" />}
          onPress={() => (verifying ? openRent() : setPaying(bill))}
        >
          {verifying
            ? 'View Payment Status'
            : (overdue ? 'Pay Overdue Rent' : 'Pay Rent') + ' · ' + money(bill.balanceDue)}
        </Button>
      )}
    </View>
  );
  return (
    <Page>
      <View style={t.row}>
        <View style={t.col}>
          <Text style={t.heading}>
            Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'},{' '}
            {profile?.fullName.split(' ')[0]}
          </Text>
          <Text style={t.muted}>
            {r?.propertyName ??
              (pending ? 'Joining payment pending' : 'Awaiting room and bed allocation')}
          </Text>
        </View>
        <Badge tone={r?.bookingStatus === 'ACTIVE' ? 'good' : 'wait'}>
          {r?.bookingStatus === 'ACTIVE'
            ? 'Active Stay'
            : pending
              ? 'Reserved'
              : r
                ? 'Notice Given'
                : 'No Active Stay'}
        </Badge>
      </View>
      {overdue && (
        <>
          <View style={[t.inset, t.row, { backgroundColor: '#FEF2F2', borderColor: '#DC2626' }]}>
            <TriangleAlert color={colors.negative} size={22} />
            <View style={t.col}>
              <Text style={[t.title, { color: colors.negative }]}>Rent overdue</Text>
              <Text style={[t.body, { color: '#991B1B' }]}>
                {verifying ? 'Your payment is awaiting verification.' : 'Review your outstanding rent and due date.'}
              </Text>
            </View>
          </View>
          {rent}
        </>
      )}
      {r ? (
        <>
          <View style={[t.card, { backgroundColor: colors.primary, borderColor: colors.primary }]}>
            <View style={compact ? t.list : t.row}>
              <View style={compact ? { gap: 4 } : t.col}>
                <Text style={[t.small, { color: '#fff' }]}>Assigned Accommodation</Text>
                <Text style={[t.subheading, { color: '#fff' }]}>
                  Room {r.roomNumber} · Bed {r.bedNumber}
                </Text>
              </View>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={openRoom}
                style={{ backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, alignSelf: compact ? 'flex-start' : 'center', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={t.link}>View My Room</Text>
                <ChevronRight size={16} color={colors.link} />
              </Pressable>
            </View>
            <View style={[t.line, { backgroundColor: 'rgba(255,255,255,0.3)' }]} />
            <View style={compact ? t.list : t.row}>
              {[
                ['Floor', r.floorNumber],
                ['Joined', date(r.checkInDate)],
                ['Monthly Rent', money(r.agreedMonthlyRent)],
              ].map(([label, v]) => (
                <View key={label} style={compact ? t.row : { flexShrink: 1, gap: 4 }}>
                  <Text style={[t.small, { color: '#fff' }]}>{label}</Text>
                  <Text style={[t.value, { color: '#fff' }]}>{v}</Text>
                </View>
              ))}
            </View>
          </View>
          {!overdue && rent}
          <View style={t.card}>
            <View style={compact ? t.list : t.row}>
              <View style={[t.icon, { backgroundColor: '#ECFDF5' }]}>
                <ShieldCheck color={colors.success} size={22} />
              </View>
              <View style={compact ? { gap: 4 } : t.col}>
                <Text style={t.small}>Security Deposit</Text>
                <Text style={t.title}>{money(r.securityDepositAmount)}</Text>
              </View>
              <Link
                onPress={() => nav.navigate('Stay', { bookingId: r.bookingId, view: 'Deposit' })}
              >
                View Details
              </Link>
            </View>
          </View>
          <View style={t.list}>
            <Text style={t.subheading}>Quick Actions</Text>
            <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
              {[
                { label: 'Rent Details', Icon: Wallet, go: openRent },
                { label: 'My Room & Property', Icon: BedDouble, go: openRoom },
                { label: 'Complaints', Icon: Wrench, go: complaints },
                {
                  label: r.expectedCheckOutDate ? 'Move-Out Status' : 'Request to Leave PG',
                  Icon: LogOut,
                  go: () => nav.navigate('Stay', { bookingId: r.bookingId, view: 'Notice' }),
                },
              ].map(({ label, Icon, go }) => (
                <Pressable
                  accessibilityRole="button"
                  key={label}
                  style={[t.card, { width: compact ? '100%' : '48%', flexGrow: 1 }]}
                  onPress={go}
                >
                  <View style={t.icon}><Icon color={colors.primary} size={21} /></View>
                  <Text style={t.value}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </>
      ) : pending ? (
        <View style={t.card}>
          <Text style={t.title}>Your bed is reserved</Text>
          <Pair label="Planned Joining Date">{date(pending.checkInDate)}</Pair>
          <Button
            onPress={() => nav.navigate('Stay', { bookingId: pending.id, view: 'Agreement' })}
          >
            Continue Registration
          </Button>
        </View>
      ) : (
        <View style={t.card}>
          <View style={[t.icon, { alignSelf: 'center' }]}><BedDouble color={colors.primary} /></View>
          <Text style={[t.subheading, { textAlign: 'center' }]}>Ready for your next stay</Text>
          <Text style={t.muted}>Enter the invitation code sent by your property owner.</Text>
          <Field
            label="Invitation Code"
            autoCapitalize="none"
            autoCorrect={false}
            value={code}
            onChangeText={setCode}
          />
          <Button
            disabled={mutating || !code.trim()}
            onPress={() =>
              void acceptInvitationCode(code.trim())
                .then(() => setCode(''))
                .catch(() => {})
            }
          >
            Verify Invitation Link
          </Button>
        </View>
      )}
      <View style={t.card}>
        <View style={t.row}>
          <Receipt color={colors.primary} size={20} />
          <View style={t.col}>
            <Item onPress={history}>Receipts & History</Item>
          </View>
        </View>
        {r && <Item onPress={() => nav.navigate('FoodMenu')}>Weekly Food Menu</Item>}
        <Item onPress={() => nav.navigate('Announcements')}>Announcements</Item>
      </View>
      {latest.length > 0 && (
        <View style={t.list}>
          <Text style={t.title}>Important Updates</Text>
          {latest.slice(0, 3).map((a) => (
            <View style={[t.inset, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]} key={a.id}>
              <View style={[t.row, { justifyContent: 'flex-start' }]}>
                <CalendarClock color={colors.warning} size={18} />
                <Text style={[t.value, { color: colors.warning }]}>{a.title}</Text>
              </View>
              <Text style={t.muted}>{a.content}</Text>
            </View>
          ))}
        </View>
      )}
      <PastStays />
      {paying && <DirectCheckout invoice={paying} close={() => setPaying(undefined)} />}
    </Page>
  );
}
