import Shield from 'lucide-react-native/icons/shield';
import Check from 'lucide-react-native/icons/check';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import IndianRupee from 'lucide-react-native/icons/indian-rupee';
import Bell from 'lucide-react-native/icons/bell';
import Wrench from 'lucide-react-native/icons/wrench';
import CalendarClock from 'lucide-react-native/icons/calendar-clock';
import FileX2 from 'lucide-react-native/icons/file-x-2';
import FileClock from 'lucide-react-native/icons/file-clock';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Lock from 'lucide-react-native/icons/lock';
import LogOut from 'lucide-react-native/icons/log-out';
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Text, View, Pressable, Modal, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { usePortalData } from '../../context/PortalDataContext';
import { SecuritySettingsSection } from '../../components/SecuritySettingsSection';
import { DeleteAccountModal } from '../../components/DeleteAccountModal';
import { NotificationItem } from '../../types/domain';
import { formatDateShort as date } from '../../utils/displayFormatters';
import {
  Page,
  t,
  colors,
  money,
  Badge,
  Button,
  InfoBox,
  Pair,
  Item,
  Field,
  Sheet,
  Choices,
  HorizontalChoices,
  Link,
  useTenantNav,
} from './TenantUI';
import { PastStays } from './MyRoomScreen';

function getInitials(name?: string | null) {
  return (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((v) => v[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function ResidentProfileScreen() {
  const { user, signOut } = useAuth();
  const { residentProfile: p, assignedRoom: r, unreadNotificationsCount } = usePortalData();
  const nav = useTenantNav();
  const [sheet, setSheet] = useState<'logout' | 'kyc'>();
  const name = p?.fullName ?? user?.fullName;
  const initials = getInitials(name);
  return (
    <Page>
      <View style={t.card}>
        <View style={t.row}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              backgroundColor: colors.primary,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <Text style={[t.subheading, { color: '#fff' }]}>{initials}</Text>
          </View>
          <View style={t.col}>
            <Text style={t.subheading}>{name}</Text>
            <Text style={t.muted}>{user?.phone}</Text>
            {p?.email || user?.email ? (
              <Text style={t.small}>{p?.email ?? user?.email}</Text>
            ) : null}
          </View>
        </View>
        <View style={t.line} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <Badge tone={r ? 'good' : 'wait'}>
            {r?.bookingStatus === 'ACTIVE' ? 'Active Stay' : r ? 'Notice Given' : 'No Active Stay'}
          </Badge>
          <Badge tone={p?.kycVerified ? 'good' : 'wait'}>
            {p?.kycVerified
              ? 'KYC Verified'
              : p?.kycStatus === 'REJECTED'
                ? 'KYC Rejected'
                : 'KYC Pending'}
          </Badge>
          {r && (
            <View
              style={{
                backgroundColor: colors.tint,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text style={[t.link, { fontSize: 11, lineHeight: 16 }]}>
                Room {r.roomNumber} · Bed {r.bedNumber}
              </Text>
            </View>
          )}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={[t.small, { fontFamily: 'InterSemiBold', paddingHorizontal: 4 }]}>
          My Accommodation
        </Text>
        <View style={[t.card, { gap: 0, paddingVertical: 4 }]}>
          <Item onPress={() => nav.navigate('ResidentTabs', { screen: 'MyRoom' })}>
            My Room & Bed
          </Item>
          {r && (
            <>
              <View style={t.line} />
              <Item onPress={() => nav.navigate('Stay', { bookingId: r.bookingId, view: 'Notice' })}>
                {r.expectedCheckOutDate ? 'Move-Out Status' : 'Request to Leave PG'}
              </Item>
            </>
          )}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={[t.small, { fontFamily: 'InterSemiBold', paddingHorizontal: 4 }]}>
          Payments & Deposits
        </Text>
        <View style={[t.card, { gap: 0, paddingVertical: 4 }]}>
          <Item onPress={() => nav.navigate('PaymentHistory')}>Payment History</Item>
          {r && (
            <>
              <View style={t.line} />
              <Item onPress={() => nav.navigate('Stay', { bookingId: r.bookingId, view: 'Deposit' })}>
                Security Deposit
              </Item>
              <View style={t.line} />
              <Item
                onPress={() => nav.navigate('Stay', { bookingId: r.bookingId, view: 'Settlement' })}
              >
                Settlement Information
              </Item>
            </>
          )}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={[t.small, { fontFamily: 'InterSemiBold', paddingHorizontal: 4 }]}>
          Services
        </Text>
        <View style={[t.card, { gap: 0, paddingVertical: 4 }]}>
          <Item onPress={() => nav.navigate('ResidentTabs', { screen: 'ResidentComplaints' })}>
            My Complaints
          </Item>
          <View style={t.line} />
          <Item onPress={() => nav.navigate('Notifications')}>
            Notifications ({unreadNotificationsCount})
          </Item>
          <View style={t.line} />
          <Item onPress={() => nav.navigate('Announcements')}>Property Announcements</Item>
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={[t.small, { fontFamily: 'InterSemiBold', paddingHorizontal: 4 }]}>
          Account
        </Text>
        <View style={[t.card, { gap: 0, paddingVertical: 4 }]}>
          <Item onPress={() => setSheet('kyc')}>KYC Details</Item>
          <View style={t.line} />
          <Item onPress={() => nav.navigate('Settings')}>Account Settings</Item>
        </View>
      </View>
      <PastStays />
      <Pressable
        accessibilityRole="button"
        onPress={() => setSheet('logout')}
        style={({ pressed }) => [
          t.card,
          t.row,
          { minHeight: 52, paddingVertical: 12, opacity: pressed ? 0.78 : 1 },
        ]}
      >
        <Text style={[t.title, { color: colors.negative }]}>Log Out</Text>
        <LogOut color={colors.negative} size={20} />
      </Pressable>
      {sheet === 'kyc' && <KycDetails close={() => setSheet(undefined)} />}
      {sheet === 'logout' && (
        <Modal transparent animationType="fade" onRequestClose={() => setSheet(undefined)}>
          <ScrollView style={{ backgroundColor: 'rgba(17,24,39,0.45)' }}
            contentContainerStyle={{ flexGrow: 1, padding: 16, justifyContent: 'center', alignItems: 'center' }}>
            <View style={[t.card, { width: '100%', maxWidth: 358, padding: 20, gap: 16, borderRadius: 20 }]}>
              <View style={[t.icon, { backgroundColor: '#FEF2F2', width: 48, height: 48, borderRadius: 24 }]}>
                <LogOut color={colors.negative} size={22} />
              </View>
              <View style={{ gap: 4 }}>
                <Text style={t.subheading}>Log out of GrihaSutra?</Text>
                <Text style={t.muted}>You can sign in again using your registered phone number.</Text>
              </View>
              <View style={[t.inset, t.row, { justifyContent: 'flex-start', gap: 12 }]}>
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: colors.primary,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={[t.value, { color: '#fff', fontSize: 14 }]}>{initials || 'T'}</Text>
                </View>
                <View style={t.col}>
                  <Text style={t.value}>{name ?? 'Tenant'}</Text>
                  <Text style={t.small}>{user?.phone}</Text>
                </View>
              </View>
              <View style={t.row}>
                <View style={t.col}>
                  <Button secondary onPress={() => setSheet(undefined)}>
                    Cancel
                  </Button>
                </View>
                <View style={t.col}>
                  <Button
                    danger
                    onPress={() => {
                      setSheet(undefined);
                      requestAnimationFrame(() => {
                        void signOut();
                      });
                    }}
                  >
                    Log Out
                  </Button>
                </View>
              </View>
            </View>
          </ScrollView>
        </Modal>
      )}
    </Page>
  );
}
export function KycDetails({ close }: { close: () => void }) {
  const { residentProfile: p, updateResidentSelfProfile, mutating, error } = usePortalData();
  const [doc, setDoc] = useState(p?.idProofType || 'Aadhaar Card');
  const [digits, setDigits] = useState(p?.idProofLast4 || '');
  const rejected = p?.kycStatus === 'REJECTED';
  const [edit, setEdit] = useState(!p?.idProofLast4);
  return (
    <Sheet title="KYC Details" close={close}>
      <View
        style={[
          t.card,
          t.row,
          {
            justifyContent: 'flex-start',
            gap: 12,
            backgroundColor: p?.kycVerified ? '#ECFDF5' : rejected ? '#FEF2F2' : '#FFFBEB',
            borderColor: p?.kycVerified ? '#A7F3D0' : rejected ? '#FECACA' : '#FDE68A',
          },
        ]}
      >
        <View
          style={[
            t.icon,
            {
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: '#fff',
            },
          ]}
        >
          {p?.kycVerified ? (
            <ShieldCheck color={colors.success} size={22} />
          ) : rejected ? (
            <FileX2 color={colors.negative} size={22} />
          ) : (
            <FileClock color={colors.warning} size={22} />
          )}
        </View>
        <View style={t.col}>
          <Text
            style={[
              t.title,
              { color: p?.kycVerified ? colors.success : rejected ? colors.negative : colors.warning },
            ]}
          >
            {p?.kycVerified ? 'Identity Verified' : rejected ? 'KYC Rejected' : 'KYC Verification'}
          </Text>
          <Text
            style={[
              t.small,
              { color: p?.kycVerified ? colors.success : rejected ? colors.negative : colors.warning },
            ]}
          >
            {p?.kycVerified
              ? 'Verified by your property owner'
              : rejected
                ? 'Please re-submit your ID details below'
                : p?.idProofLast4
                  ? 'Pending owner verification'
                  : 'Submit your ID details for verification'}
          </Text>
        </View>
      </View>
      <View style={t.card}>
        <Text style={t.title}>Submitted Document</Text>
        <View style={[t.row, { flexWrap: 'wrap', rowGap: 4 }]}>
          <Text style={t.muted}>Verification Status</Text>
          <Badge tone={p?.kycVerified ? 'good' : rejected ? 'bad' : 'wait'}>
            {p?.kycVerified
              ? 'Verified'
              : rejected
                ? 'Rejected'
                : p?.idProofLast4
                  ? 'Pending Verification'
                  : 'Not submitted'}
          </Badge>
        </View>
        <View style={t.line} />
        <Pair label="Tenant Name">{p?.fullName}</Pair>
        {rejected && (
          <View style={[t.inset, { backgroundColor: '#FEF2F2' }]}>
            <Text style={[t.title, { color: colors.negative }]}>Re-submission Required</Text>
            <Text style={t.value}>Reason from Owner</Text>
            <Text style={t.body}>{p.kycRejectionReason}</Text>
          </View>
        )}
        {edit && !p?.kycVerified ? (
          <>
            <Text style={t.value}>Identity Document Type</Text>
            <Choices
              options={['Aadhaar Card', 'Passport', 'Driving Licence', 'Voter ID']}
              value={doc}
              onChange={setDoc}
            />
            <Field
              label="Document Number (last 4 only)"
              value={digits}
              onChangeText={setDigits}
              autoCapitalize="characters"
              maxLength={4}
            />
            <Text style={t.small}>
              Document upload unavailable. Present your original ID to the property owner for
              verification.
            </Text>
            <Button
              disabled={mutating || !/^[A-Za-z0-9]{4}$/.test(digits)}
              onPress={() =>
                void updateResidentSelfProfile({ idProofType: doc, idProofLast4: digits })
                  .then(() => setEdit(false))
                  .catch(() => {})
              }
            >
              {rejected ? 'Re-submit for Verification' : 'Save ID Details'}
            </Button>
          </>
        ) : (
          <>
        <Pair label="Document Type">{p?.idProofType}</Pair>
        <Pair label="Document Number">
          {p?.idProofLast4 ? '•••• •••• ' + p.idProofLast4.slice(-4) : '—'}
        </Pair>
        {!p?.kycVerified && (
          <Button secondary onPress={() => setEdit(true)}>
            {rejected ? 'Re-submit KYC' : 'Update ID Details'}
          </Button>
        )}
          </>
        )}
        {error && <Text accessibilityRole="alert" style={[t.body, { color: colors.negative }]}>{error}</Text>}
      </View>
      <View style={[t.card, { flexDirection: 'row', alignItems: 'flex-start', gap: 12 }]}>
        <Lock size={20} color={colors.primary} style={{ marginTop: 2 }} />
        <View style={t.col}>
          <Text style={t.value}>Privacy & Document Protection</Text>
          <Text style={t.small}>
            Your KYC document number is masked for security. Full document details are handled only for tenant verification by your property owner.
          </Text>
        </View>
      </View>
    </Sheet>
  );
}
export function SettingsScreen() {
  const { user, deleteAccount } = useAuth();
  const {
    notificationPreferences: p,
    updateNotificationPreferences,
    mutating,
    error,
    fetchNotificationPreferences,
  } = usePortalData();
  const [sheet, setSheet] = useState<'edit' | 'preferences'>();
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [draft, setDraft] = useState({
    dueRemindersEnabled: p?.dueRemindersEnabled ?? true,
    overdueRemindersEnabled: p?.overdueRemindersEnabled ?? true,
    paymentAlertsEnabled: p?.paymentAlertsEnabled ?? true,
  });
  useEffect(() => {
    if (p) {
      setDraft({
        dueRemindersEnabled: p.dueRemindersEnabled,
        overdueRemindersEnabled: p.overdueRemindersEnabled,
        paymentAlertsEnabled: p.paymentAlertsEnabled,
      });
    }
  }, [p]);
  const fields = [
    ['dueRemindersEnabled', 'Rent Reminders', 'Monthly due date reminders before rent is due'],
    ['overdueRemindersEnabled', 'Overdue Reminders', 'Alerts when a rent invoice passes its due date'],
    ['paymentAlertsEnabled', 'Payment Updates', 'Receipts, UTR verification & payment status'],
  ] as const;
  async function savePreferences() {
    try {
      await updateNotificationPreferences(draft);
      setSheet(undefined);
    } catch {
      // Error surfaced via PortalDataContext error state
    }
  }
  return (
    <Page>
      <View style={[t.card, { gap: 0, paddingVertical: 4 }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setSheet('edit')}
          style={[t.row, { minHeight: 56, paddingVertical: 12 }]}
        >
          <View style={t.col}>
            <Text style={[t.body, { fontFamily: 'InterSemiBold' }]}>Edit Personal Information</Text>
            <Text style={t.small}>Occupation, emergency contact & residential address</Text>
          </View>
          <ChevronRight size={18} color={colors.muted} />
        </Pressable>
        <View style={t.line} />
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (p) {
              setDraft({
                dueRemindersEnabled: p.dueRemindersEnabled,
                overdueRemindersEnabled: p.overdueRemindersEnabled,
                paymentAlertsEnabled: p.paymentAlertsEnabled,
              });
            } else {
              void fetchNotificationPreferences().catch(() => {});
            }
            setSheet('preferences');
          }}
          style={[t.row, { minHeight: 56, paddingVertical: 12 }]}
        >
          <View style={t.col}>
            <Text style={[t.body, { fontFamily: 'InterSemiBold' }]}>Notification Preferences</Text>
            <Text style={t.small}>Rent reminders, overdue & payment alerts</Text>
          </View>
          <ChevronRight size={18} color={colors.muted} />
        </Pressable>
        <View style={t.line} />
        <View style={[t.row, { minHeight: 56, paddingVertical: 12 }]}>
          <View style={t.col}>
            <Text style={[t.body, { fontFamily: 'InterSemiBold' }]}>Authentication Method</Text>
            <Text style={t.small}>Phone OTP ({user?.phone ?? '—'})</Text>
          </View>
          <Badge tone="good">Verified</Badge>
        </View>
        <View style={t.line} />
        <View style={[t.row, { minHeight: 56, paddingVertical: 12 }]}>
          <View style={t.col}>
            <Text style={[t.body, { fontFamily: 'InterSemiBold' }]}>Display Language</Text>
            <Text style={t.small}>English (India)</Text>
          </View>
          <Lock size={18} color={colors.muted} />
        </View>
      </View>
      <SecuritySettingsSection tenant />
      <View style={[t.inset, { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#fff' }]}>
        <Shield size={18} color={colors.primary} style={{ marginTop: 1 }} />
        <Text style={[t.small, { flex: 1, lineHeight: 18 }]}>
          Property assignments, monthly rent, security deposit agreements, and verified payment records are managed by your PG owner and cannot be altered here.
        </Text>
      </View>
      <View style={[t.card, { borderColor: '#FECACA', backgroundColor: '#FEF2F2' }]}>
        <Text style={[t.title, { color: '#991B1B' }]}>Danger Zone</Text>
        <Text style={t.small}>
          Permanently delete and anonymize your resident account. Active stays, unpaid invoices, or
          unsettled deposits must be resolved first.
        </Text>
        <Button
          danger
          testID="resident-delete-account-button"
          onPress={() => setDeleteModalOpen(true)}
        >
          Delete Account
        </Button>
      </View>
      <DeleteAccountModal
        visible={deleteModalOpen}
        roleLabel="Resident"
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={async (reason) => {
          await deleteAccount(reason);
          setDeleteModalOpen(false);
        }}
      />
      {sheet === 'edit' && <PersonalInfo close={() => setSheet(undefined)} />}
      {sheet === 'preferences' && (
        <Sheet
          title="Notification Preferences"
          close={() => setSheet(undefined)}
          hideClose
          footer={
            p ? (
              <Button disabled={mutating} onPress={savePreferences}>
                Save Preferences
              </Button>
            ) : undefined
          }
        >
          {p ? (
            <View style={[t.card, { gap: 0, paddingVertical: 4 }]}>
              {fields.map(([key, label, subtitle], idx) => {
                const checked = draft[key];
                return (
                  <React.Fragment key={key}>
                    {idx > 0 && <View style={t.line} />}
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={label}
                      accessibilityState={{ checked, disabled: mutating }}
                      disabled={mutating}
                      onPress={() => setDraft((prev) => ({ ...prev, [key]: !prev[key] }))}
                      style={[t.row, { minHeight: 56, paddingVertical: 12 }]}
                    >
                      <View style={t.col}>
                        <Text style={[t.body, { fontFamily: 'InterSemiBold' }]}>{label}</Text>
                        <Text style={t.small}>{subtitle}</Text>
                      </View>
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 12,
                          backgroundColor: checked ? colors.primary : '#fff',
                          borderWidth: checked ? 0 : 1.5,
                          borderColor: '#D1D5DB',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {checked && <Check size={14} color="#fff" />}
                      </View>
                    </Pressable>
                  </React.Fragment>
                );
              })}
            </View>
          ) : (
            <Button onPress={() => void fetchNotificationPreferences().catch(() => {})}>
              Load Preferences
            </Button>
          )}
          <InfoBox>
            Mandatory account security, OTP verification, and statutory stay termination notices cannot be turned off.
          </InfoBox>
          {error && <Text style={t.body}>{error}</Text>}
        </Sheet>
      )}
    </Page>
  );
}
export function PersonalInfo({ close }: { close: () => void }) {
  const { residentProfile: p, updateResidentSelfProfile, mutating } = usePortalData();
  const { user, updateAccountFullName } = useAuth();
  const [name, setName] = useState(p?.fullName || user?.fullName || '');
  const [occupation, setOccupation] = useState(p?.occupation ?? '');
  const [contact, setContact] = useState(p?.emergencyContactName ?? '');
  const [phone, setPhone] = useState(p?.emergencyContactPhone ?? '');
  const [address, setAddress] = useState(p?.permanentAddress ?? '');
  const [issue, setIssue] = useState('');
  async function save() {
    if (!name.trim() || !/^([+]?[1-9]\d{7,14})?$/.test(phone.trim())) {
      setIssue('Check your name and emergency phone number.');
      return;
    }
    try {
      if (!p?.kycVerified && name.trim() !== user?.fullName)
        await updateAccountFullName(name.trim());
      await updateResidentSelfProfile({
        occupation: occupation.trim(),
        emergencyContactName: contact.trim(),
        emergencyContactPhone: phone.trim(),
        permanentAddress: address.trim(),
      });
      close();
    } catch (e) {
      setIssue(e instanceof Error ? e.message : 'Could not save your details.');
    }
  }
  return (
    <Sheet
      title="Edit Personal Information"
      close={close}
      footer={
        <View style={t.row}>
          <View style={t.col}>
            <Button secondary onPress={close}>
              Cancel
            </Button>
          </View>
          <View style={t.col}>
            <Button disabled={mutating} onPress={save}>
              Save Changes
            </Button>
          </View>
        </View>
      }
    >
      <View style={t.card}>
        <View style={t.row}>
          <Text style={t.title}>Verified Identity</Text>
          {p?.kycVerified ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                backgroundColor: '#F3F4F6',
                borderRadius: 999,
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <Lock size={12} color={colors.muted} />
              <Text style={[t.small, { fontFamily: 'InterSemiBold' }]}>Locked</Text>
            </View>
          ) : null}
        </View>
        {p?.kycVerified ? (
          <View style={{ gap: 6 }}>
            <Text style={t.small}>Full Name</Text>
            <View style={[t.inset, { minHeight: 48, justifyContent: 'center' }]}>
              <Text style={t.muted}>{name}</Text>
            </View>
          </View>
        ) : (
          <Field label="Full Name" value={name} onChangeText={setName} maxLength={120} />
        )}
        <View style={{ gap: 6 }}>
          <Text style={t.small}>Registered Phone Number</Text>
          <View style={[t.inset, { minHeight: 48, justifyContent: 'center' }]}>
            <Text style={t.muted}>{user?.phone ?? '—'}</Text>
          </View>
        </View>
        {p?.email || user?.email ? (
          <Pair label="Email Address">{p?.email ?? user?.email}</Pair>
        ) : null}
        <Text style={t.small}>
          Your verified phone number{p?.kycVerified ? ' and KYC-linked name' : ''} cannot be changed here. Contact your PG owner to request a correction.
        </Text>
      </View>
      <View style={t.card}>
        <Text style={t.title}>Contact & Address</Text>
        <Field label="Occupation" value={occupation} onChangeText={setOccupation} maxLength={120} />
        <Field
          label="Emergency Contact Name"
          value={contact}
          onChangeText={setContact}
          maxLength={120}
        />
        <Field
          label="Emergency Contact Phone"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          maxLength={16}
        />
        <Field
          label="Permanent Residential Address"
          multiline
          value={address}
          onChangeText={setAddress}
          maxLength={500}
        />
      </View>
      {issue && <Text accessibilityRole="alert" style={[t.body, { color: colors.negative }]}>{issue}</Text>}
    </Sheet>
  );
}

const topics = ['All', 'Payments', 'Complaints', 'Move-Out', 'Deposit'] as const;
function topic(n: NotificationItem) {
  if (/deposit|settlement|refund/i.test(n.title)) return 'Deposit';
  if (n.type === 'BOOKING') return 'Move-Out';
  if (n.type === 'COMPLAINT') return 'Complaints';
  if (['PAYMENT', 'INVOICE', 'RENT_REVISION'].includes(n.type)) return 'Payments';
  return 'Other';
}
function NotificationIcon({ item }: { item: NotificationItem }) {
  const group = topic(item);
  const confirmed = /verified|confirmed|paid/i.test(item.title);
  const Icon = confirmed
    ? CircleCheck
    : group === 'Payments'
      ? CalendarClock
      : group === 'Complaints'
        ? Wrench
        : Bell;
  const bg = confirmed ? '#ECFDF5' : group === 'Payments' ? '#FFFBEB' : colors.tint;
  const fg = confirmed ? colors.success : group === 'Payments' ? colors.warning : colors.link;
  return (
    <View style={[t.icon, { borderRadius: 20, backgroundColor: bg }]}>
      <Icon size={20} color={fg} />
    </View>
  );
}
export function NotificationsScreen() {
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    assignedRoom,
    bookings,
    invoices,
  } = usePortalData();
  const nav = useTenantNav();
  const stackNav = useNavigation();
  const [filter, setFilter] = useState<(typeof topics)[number]>('All');
  const [selected, setSelected] = useState<NotificationItem>();
  useLayoutEffect(() => {
    stackNav.setOptions({ headerRight: undefined, headerTitleAlign: 'center' });
  }, [stackNav]);
  const list = notifications.filter((n) => filter === 'All' || filter === topic(n));
  const matchedInvoice =
    selected && topic(selected) === 'Payments'
      ? invoices.find(
          (inv) =>
            (selected.referenceId && inv.id === selected.referenceId) ||
            selected.body.includes(inv.invoiceNumber)
        )
      : undefined;
  function follow(n: NotificationItem) {
    setSelected(undefined);
    const group = topic(n);
    const stay = n.referenceId
      ? bookings.find((b) => b.id === n.referenceId)?.id
      : assignedRoom?.bookingId;
    if ((group === 'Move-Out' || group === 'Deposit') && stay)
      nav.navigate('Stay', {
        bookingId: stay,
        view: group === 'Deposit' ? 'Settlement' : 'Notice',
      });
    else if (n.type === 'ANNOUNCEMENT') nav.navigate('Announcements');
    else
      nav.navigate('ResidentTabs', {
        screen:
          n.targetType === 'KYC'
            ? 'ResidentProfile'
            : group === 'Complaints'
              ? 'ResidentComplaints'
              : n.type === 'RENT_REVISION'
                ? 'MyRoom'
                : group === 'Payments'
                  ? 'MyPayments'
                  : 'ResidentHome',
      });
  }
  return (
    <Page>
      <View style={[t.row, { justifyContent: 'space-between', marginVertical: -8 }]}>
        <Text style={t.small}>{notifications.filter((n) => !n.read).length} unread</Text>
        <Link onPress={() => void markAllNotificationsRead().catch(() => {})}>
          Mark All as Read
        </Link>
      </View>
      <HorizontalChoices options={topics} value={filter} onChange={setFilter} />
      {list.length === 0 && (
        <View style={[t.card, t.center, { paddingVertical: 28 }]}>
          <Text style={t.muted}>No notifications here yet.</Text>
        </View>
      )}
      {list.map((n) => (
        <Pressable
          key={n.id}
          accessibilityRole="button"
          onPress={() => {
            setSelected(n);
            if (!n.read) void markNotificationRead(n.id).catch(() => {});
          }}
          style={[t.card, !n.read && { borderColor: colors.primary }]}
        >
          <View style={[t.row, { alignItems: 'flex-start', gap: 12 }]}>
            <NotificationIcon item={n} />
            <View style={t.col}>
              <Text style={t.title}>{n.title}</Text>
              <Text style={t.body}>{n.body}</Text>
              <Text style={t.small}>{new Date(n.createdAt).toLocaleString('en-IN')}</Text>
            </View>
            {!n.read && (
              <View
                accessible
                accessibilityLabel="New"
                style={{
                  backgroundColor: colors.primary,
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  marginTop: 6,
                }}
              />
            )}
          </View>
        </Pressable>
      ))}
      {selected && (
        <Sheet
          title="Notification Details"
          close={() => setSelected(undefined)}
          hideClose
          footer={
            matchedInvoice && matchedInvoice.balanceDue > 0 ? (
              <>
                <Button
                  icon={<IndianRupee size={16} color="#fff" />}
                  onPress={() => follow(selected)}
                >
                  Pay Rent · {money(matchedInvoice.balanceDue)}
                </Button>
                <Button secondary onPress={() => follow(selected)}>
                  View Rent Breakdown
                </Button>
              </>
            ) : (
              <Button onPress={() => follow(selected)}>View Details</Button>
            )
          }
        >
          <View style={t.card}>
            <View style={[t.row, { justifyContent: 'flex-start', gap: 12, alignItems: 'flex-start' }]}>
              <NotificationIcon item={selected} />
              <View style={t.col}>
                <Badge tone={topic(selected) === 'Payments' ? 'wait' : 'info'}>
                  {topic(selected)}
                </Badge>
                <Text style={t.subheading}>{selected.title}</Text>
                <Text style={t.small}>{new Date(selected.createdAt).toLocaleString('en-IN')}</Text>
              </View>
            </View>
            <View style={t.line} />
            <Text style={t.body}>{selected.body}</Text>
          </View>
          {matchedInvoice && (
            <View style={t.card}>
              <Text style={t.title}>Stay & Billing Details</Text>
              {assignedRoom && (
                <>
                  <Pair label="Property">{assignedRoom.propertyName}</Pair>
                  <Pair label="Room & Bed">
                    Room {assignedRoom.roomNumber} · Bed {assignedRoom.bedNumber}
                  </Pair>
                </>
              )}
              {matchedInvoice.billingMonth ? (
                <Pair label="Billing Period">{date(matchedInvoice.billingMonth)}</Pair>
              ) : null}
              <View style={t.line} />
              <Pair label="Invoice">{matchedInvoice.invoiceNumber}</Pair>
              <Pair label="Amount Due">{money(matchedInvoice.balanceDue)}</Pair>
              <Pair label="Due Date" tone={matchedInvoice.status === 'OVERDUE' ? 'bad' : 'wait'}>
                {date(matchedInvoice.dueDate)}
              </Pair>
            </View>
          )}
        </Sheet>
      )}
    </Page>
  );
}
