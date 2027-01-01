import React, { useEffect, useRef, useState } from 'react';
import { RouteProp, useRoute } from '@react-navigation/native';
import type { OwnerTabParamList } from '../../navigation/OwnerNavigator';
import { BackHandler, Pressable, Switch, Text, View, useWindowDimensions } from 'react-native';
import { pgApi } from '../../api/pgApi';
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
import { TYPOGRAPHY } from '../../theme/tokens';
import type { BookingItem, PaymentMethod, StayDetails } from '../../types/domain';
import { formatDateShort, formatINR } from '../../utils/displayFormatters';
import { currency, paise } from './money';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { Detail, RoomPreview, StayFinances, StayLog, styles } from './StayPanels';
import { StatCard } from './StatCard';
import { PALETTE } from '../../theme/colors';

const pages = [
  { value: 'NOTICE_GIVEN', label: 'Move-outs' },
  { value: 'CHECKED_OUT', label: 'Completed' },
  { value: 'ACTIVE', label: 'Active stays' },
  { value: 'PENDING', label: 'Joining' },
] as const;

const followingDay = (day: string) => {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

const indiaToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
function validDay(day: string) {
  const parsed = new Date(day + 'T00:00:00Z');
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === day;
}
function Title({ title, back }: { title: string; back?: () => void }) {
  return (
    <View style={[styles.row, { gap: 8 }]}>
      {back && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={back}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: -12 }}
        >
          <Ionicons name="arrow-back" size={24} color={PALETTE.primary} />
        </Pressable>
      )}
      <Text accessibilityRole="header" style={[TYPOGRAPHY.h2, { flex: 1 }]}>
        {title}
      </Text>
    </View>
  );
}
export function LeavingResidentsScreen({
  navigation,
}: {
  navigation?: BottomTabNavigationProp<OwnerTabParamList, 'LeavingResidents'>;
}) {
  const { width, fontScale } = useWindowDimensions();
  const stackStats = width / fontScale < 340;
  const {
    bookings,
    bookingsMeta,
    selectedProperty,
    dashboardStats,
    refreshAll,
    refreshing,
    residents,
    ownerBeds,
    rooms,
    error,
  } = usePortalData();
  const submitting = useRef(false);
  const [selected, setSelected] = useState('');
  const [status, setStatus] = useState<(typeof pages)[number]['value']>('NOTICE_GIVEN');
  const [search, setSearch] = useState('');
  const [calendar, setCalendar] = useState(false);
  const [preview, setPreview] = useState(false);
  const [policy, setPolicy] = useState(false);
  const [departures, setDepartures] = useState(false);
  const [filter, setFilter] = useState('All');
  const [fromRoute, setFromRoute] = useState(false);
  const [month, setMonth] = useState(indiaToday().slice(0, 7));
  const [day, setDay] = useState('');
  const [details, setDetails] = useState<Record<string, StayDetails>>({});
  const [failure, setFailure] = useState('');
  const [version, setVersion] = useState(0);

  const { params } = useRoute<RouteProp<OwnerTabParamList, 'LeavingResidents'>>();
  const [saving, setSaving] = useState(false);
  const [requested, setRequested] = useState('');
  useEffect(() => {
    if (!params) return;
    setStatus(params.page ?? 'NOTICE_GIVEN');
    setFilter('All');
    setSearch('');
    setSelected('');
    setCalendar(false);
    setPreview(false);
    setPolicy(false);
    setFromRoute(Boolean(params.bookingId));
    setRequested(params.bookingId ?? '');
  }, [params]);
  const back = () => {
    if (submitting.current) return true;
    if (selected || requested) {
      setSelected('');
      setRequested('');
      if (fromRoute && navigation?.canGoBack()) navigation.goBack();
      setFromRoute(false);
    } else if (preview) setPreview(false);
    else if (policy) setPolicy(false);
    else if (calendar) setCalendar(false);
    else return false;
    return true;
  };
  useEffect(() => {
    if (!navigation) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => navigation.isFocused() && back()
    );
    return () => subscription.remove();
  });
  const [allStays, setAllStays] = useState<BookingItem[]>();
  const propertyId = selectedProperty?.id;
  const paged = bookingsMeta.hasNext || !!bookingsMeta.filtered;
  useEffect(() => {
    let active = true;
    setAllStays(undefined);
    setFailure('');
    if (!paged || !propertyId) return;
    const loadStays = async () => {
      const rows = new Map<string, BookingItem>();
      for (let page = 0; active; page++) {
        const result = await pgApi.searchBookings({ propertyId, page, size: 100 });
        for (const item of result.items)
          if (item.propertyId === propertyId) rows.set(item.id, item);
        if (!result.hasNext) break;
      }
      if (active) setAllStays([...rows.values()]);
    };
    loadStays().catch((e) => {
      if (active) setFailure(e.message);
    });
    return () => {
      active = false;
    };
  }, [paged, propertyId, version, bookings]);

  const source = paged && allStays ? allStays : bookings;
  useEffect(() => {
    if (!requested) return;
    const match = source.find((b) => b.id === requested && b.propertyId === propertyId);
    if (match && match.status !== 'CANCELLED') {
      setStatus(match.status);
      setSelected(match.id);
      setRequested('');
    }
  }, [requested, source, propertyId]);
  const scoped = source.filter((b) => b.propertyId === propertyId && b.status === status);
  useEffect(() => {
    let active = true;
    setDetails({});
    if (selected) {
      setFailure('');
      pgApi
        .getStay(selected)
        .then((d) => {
          if (d.bookingId !== selected) throw new Error('Stay unavailable.');
          if (active) setDetails({ [d.bookingId]: d });
        })
        .catch((e) => {
          if (active) setFailure(e.message);
        });
    }
    return () => {
      active = false;
    };
  }, [selected, version]);

  const label = (b: BookingItem) =>
    residents.find((r) => r.userId === b.residentId)?.fullName ?? 'Stay #' + b.id.slice(0, 8);
  const address = (b: BookingItem) =>
    [
      rooms.find((r) => r.id === b.roomId)?.roomNumber,
      ownerBeds.find((bed) => bed.id === b.bedId)?.bedCode,
    ]
      .filter(Boolean)
      .join(' · ');
  const notices = scoped.filter((b) => b.status === 'NOTICE_GIVEN' && b.expectedCheckOutDate);
  const moveOuts = notices.filter((b) => b.noticeApproved);
  const today = indiaToday();
  const thisMonth = today.slice(0, 7);
  const next = new Date(thisMonth + '-01T00:00:00Z');
  next.setUTCMonth(next.getUTCMonth() + 1);
  const nextMonth = next.toISOString().slice(0, 7);
  const ready = !paged || !!allStays;
  const overdue = moveOuts.filter((b) => b.expectedCheckOutDate! < today);
  const pending = notices.filter((b) => !b.noticeApproved);
  const scheduled = moveOuts.filter((b) => b.expectedCheckOutDate! >= today);
  const monthDepartures = notices.filter((b) => b.expectedCheckOutDate!.startsWith(month));

  const vacancies = scheduled.filter((b) =>
    followingDay(b.expectedCheckOutDate!).startsWith(month)
  );
  const entries = departures ? monthDepartures : vacancies;
  const visible = (
    calendar
      ? entries.filter(
          (b) =>
            !day ||
            (departures ? b.expectedCheckOutDate : followingDay(b.expectedCheckOutDate!)) === day
        )
      : filter === 'Pending'
        ? pending
        : filter === 'Overdue'
          ? overdue
          : filter === 'Approved'
            ? moveOuts
            : scoped
  ).filter((b) =>
    (label(b) + ' ' + address(b)).toLowerCase().includes(search.trim().toLowerCase())
  );
  if (requested)
    return (
      <AppScreen>
        <Title title="Stay Details" back={back} />
        {!ready && !failure ? (
          <LoadingView message="Loading stay…" />
        ) : (
          <ErrorBanner
            message={failure || 'Stay unavailable in this property.'}
            onRetry={async () => {
              await refreshAll();
              setVersion((v) => v + 1);
            }}
          />
        )}
      </AppScreen>
    );
  const selectedStay = scoped.find((b) => b.id === selected);
  if (selected && !selectedStay) {
    return (
      <AppScreen>
        <Title title="Stay Details" back={back} />
        {(refreshing || !ready || saving) && !failure ? (
          <LoadingView message="Updating stay…" />
        ) : (
          <ErrorBanner
            message={
              failure ||
              'Stay changed or unavailable. Return to the list and open the latest record.'
            }
            onRetry={async () => {
              await refreshAll();
              setVersion((v) => v + 1);
            }}
          />
        )}
      </AppScreen>
    );
  }
  const refresh = async () => {
    try {
      await refreshAll();
    } finally {
      setVersion((v) => v + 1);
    }
  };

  if (selectedStay) {
    const d = details[selected];
    const accommodation = d?.accommodation;
    const tenant = residents.find((r) => r.userId === selectedStay.residentId);
    return (
      <AppScreen
        key={selectedStay.id}
        refreshing={refreshing}
        onRefresh={saving ? undefined : refresh}
      >
        <Title
          title={
            status === 'CHECKED_OUT'
              ? 'Historical Stay Records'
              : status === 'PENDING'
                ? 'Joining Payment Summary'
                : status === 'ACTIVE'
                  ? 'Tenant Financial Profile'
                  : 'Move-Out Details'
          }
          back={back}
        />
        <AppCard style={styles.card}>
          <View style={styles.row}>
            <Text style={[TYPOGRAPHY.h2, { flexShrink: 1 }]}>{label(selectedStay)}</Text>
            <StatusBadge label={status.replace(/_/g, ' ')} tone="tint" />
          </View>
          {tenant?.phone && (
            <Text selectable style={TYPOGRAPHY.body}>
              {tenant.phone}
            </Text>
          )}
          <Text style={TYPOGRAPHY.bodyMedium}>
            {accommodation?.propertyName ?? selectedProperty?.name}
          </Text>
          <Text style={TYPOGRAPHY.body}>
            {accommodation
              ? 'Room ' + accommodation.roomNumber + ' · Bed ' + accommodation.bedCode
              : address(selectedStay)}
          </Text>
          <Detail label="Joining Date">{formatDateShort(selectedStay.checkInDate)}</Detail>
          {selectedStay.actualCheckOutDate && (
            <Detail label="Checked Out">{formatDateShort(selectedStay.actualCheckOutDate)}</Detail>
          )}
        </AppCard>
        {d ? (
          <StayActions
            lock={submitting}
            onSaving={setSaving}
            booking={selectedStay}
            data={d}
            onDone={async (next) => {
              setDetails({});
              setStatus(next);
              setSearch('');
              setFilter('All');
              setPreview(false);
              setCalendar(false);
              await refresh();
            }}
          />
        ) : failure ? (
          <ErrorBanner message={failure} onRetry={refresh} />
        ) : (
          <LoadingView message="Loading stay…" />
        )}
      </AppScreen>
    );
  }
  if (policy)
    return (
      <AppScreen>
        <Title title="Move-Out Notice Policy" back={back} />
        <AppCard style={styles.card}>
          <Text style={TYPOGRAPHY.h2}>{selectedProperty?.name}</Text>
          <Detail label="Required Notice">
            {selectedProperty?.noticePeriodDays == null
              ? '—'
              : selectedProperty.noticePeriodDays === 0
                ? 'One calendar month'
                : selectedProperty.noticePeriodDays + ' days'}
          </Detail>
          <Detail label="Preceding Month Deadline">
            {selectedProperty?.noticeDeadlineDay ?? '—'}
          </Detail>
          <Detail label="Rental Cycle">Day {selectedProperty?.defaultBillingDay ?? '—'}</Detail>
          <Text style={TYPOGRAPHY.body}>
            Late notices remain open for review. Manage the policy from the property rent settings.
          </Text>
          {navigation && (
            <AppButton label="Manage Notice Policy" onPress={() => navigation.navigate('Properties', {policyFor:selectedProperty?.id})} />
          )}
        </AppCard>
      </AppScreen>
    );
  if (preview)
    return (
      <AppScreen refreshing={refreshing} onRefresh={refresh}>
        <Title title="Vacancy Forecast" back={back} />
        <Text style={TYPOGRAPHY.caption}>
          {selectedProperty?.name} · {month}
        </Text>
        {ready ? (
          <RoomPreview vacancies={vacancies} open={setSelected} />
        ) : failure ? (
          <ErrorBanner message={failure} onRetry={refresh} />
        ) : (
          <LoadingView message="Checking approvals…" />
        )}
      </AppScreen>
    );
  return (
    <AppScreen key={calendar ? 'calendar' : 'list'} refreshing={refreshing} onRefresh={refresh}>
      {calendar ? (
        <Title title="Vacancy Calendar" back={back} />
      ) : (
        <Title
          title={
            status === 'CHECKED_OUT'
              ? 'Completed Checkouts'
              : status === 'PENDING'
                ? 'Joining Payments'
                : status === 'ACTIVE'
                  ? 'Active Stays'
                  : 'Leaving Tenants'
          }
          back={navigation?.canGoBack() ? navigation.goBack : undefined}
        />
      )}
      <Text style={TYPOGRAPHY.caption}>
        {selectedProperty?.name ? `${selectedProperty.name} · ` : ''}
        {status === 'NOTICE_GIVEN'
          ? 'Track upcoming move-outs & vacancies'
          : status === 'CHECKED_OUT'
            ? 'Historical archive'
            : 'Stay management'}
      </Text>
      {!calendar && (
        <FilterChips branded
          options={[...pages]}
          selectedValue={status}
          onSelect={(value) => {
            setStatus(value);
            setSearch('');
            setFilter('All');
            setSelected('');
          }}
        />
      )}
      {failure || error ? <ErrorBanner message={failure || error || ''} onRetry={refresh} /> : null}
      {status === 'NOTICE_GIVEN' && (
        <>
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: stackStats ? 'column' : 'row', alignItems: 'stretch', gap: 12 }}>
              <StatCard
                layout={stackStats ? 'stacked' : 'paired'}
                label={calendar ? 'Departures' : 'Upcoming Move-outs'}
                value={ready ? String(calendar ? monthDepartures.length : scheduled.length) : '—'}
                caption={calendar ? month : 'Approved dates'}
                iconName="calendar-outline"
              />
              <StatCard
                layout={stackStats ? 'stacked' : 'paired'}
                label="Expected Vacant Beds"
                value={ready ? String(vacancies.length) : '—'}
                caption={'Confirmed · ' + month}
                iconName="bed-outline"
              />
            </View>
            <View style={{ flexDirection: stackStats ? 'column' : 'row', alignItems: 'stretch', gap: 12 }}>
            {calendar ? (
              <>
                <StatCard
                  layout={stackStats ? 'stacked' : 'paired'}
                  label="Pending"
                  value={
                    ready ? String(monthDepartures.filter((b) => !b.noticeApproved).length) : '—'
                  }
                  caption="Awaiting review"
                  iconName="time-outline"
                />
                <StatCard
                  layout={stackStats ? 'stacked' : 'paired'}
                  label="Overdue"
                  value={
                    ready
                      ? String(
                          overdue.filter((b) => b.expectedCheckOutDate!.startsWith(month)).length
                        )
                      : '—'
                  }
                  caption="Checkout pending"
                  iconName="alert-circle-outline"
                  accent
                />
              </>
            ) : (
              <>
                {[thisMonth, nextMonth].map((m) => (
                  <StatCard
                    key={m}
                    layout={stackStats ? 'stacked' : 'paired'}
                    label={m === thisMonth ? 'This Month' : 'Next Month'}
                    value={
                      ready
                        ? String(
                            moveOuts.filter((b) => b.expectedCheckOutDate!.startsWith(m)).length
                          )
                        : '—'
                    }
                    caption={m + ' departures'}
                    iconName="calendar-outline"
                  />
                ))}
              </>
            )}
            </View>
          </View>
          <AppCard style={styles.card}>
            <SectionHeader
              title={calendar ? 'Scheduled dates' : 'Monthly Vacancy Forecast'}
              actionLabel={calendar ? 'Today' : 'View Calendar'}
              onActionPress={() => {
                if (calendar) {
                  setMonth(thisMonth);
                  setDay(today);
                } else setCalendar(true);
              }}
            />
            {calendar && (
              <FilterChips branded
                options={[
                  { value: 'moves', label: 'Move-outs' },
                  { value: 'vacancies', label: 'Expected Vacancies' },
                ]}
                selectedValue={departures ? 'moves' : 'vacancies'}
                onSelect={(value) => {
                  setDepartures(value === 'moves');
                  setDay('');
                }}
              />
            )}
            <VacancyCalendar
              month={month}
              day={day}
              vacancies={ready ? entries : []}
              departures={departures}
              setMonth={(v) => {
                setMonth(v);
                setDay('');
              }}
              setDay={setDay}
              expand={calendar}
            />
            <Text style={TYPOGRAPHY.body}>
              {!ready
                ? 'Checking approvals…'
                : vacancies.length +
                  ' expected vacancies · ' +
                  monthDepartures.filter((b) => !b.noticeApproved).length +
                  ' pending review'}
            </Text>
            <Text style={TYPOGRAPHY.caption}>
              Pending notices are excluded from vacancies. Beds remain occupied until physical
              checkout.
            </Text>
            <AppButton
              label="Room-Level Preview"
              variant="outline"
              onPress={() => setPreview(true)}
            />
          </AppCard>
          {!calendar && (
            <>
              <AppCard style={styles.card}>
                <SectionHeader
                  title="Attention Required"
                  actionLabel="Policy"
                  onActionPress={() => setPolicy(true)}
                />
                <Detail label="Notices Pending Review">{ready ? pending.length : '—'}</Detail>
                <Detail label="Overdue Departures">{ready ? overdue.length : '—'}</Detail>
                <Detail label="Vacant Beds Now">{dashboardStats?.vacantBeds ?? '—'}</Detail>
              </AppCard>
              <Text style={TYPOGRAPHY.h2}>Tenant Departures</Text>
              <FilterChips branded
                options={['All', 'Pending', 'Approved', 'Overdue'].map((value) => ({
                  value,
                  label: value,
                }))}
                selectedValue={filter}
                onSelect={setFilter}
              />
            </>
          )}
        </>
      )}
      {status === 'CHECKED_OUT' && (
        <AppCard style={styles.card}>
          <Detail label="Completed Stays">{ready ? scoped.length : '—'}</Detail>
          <Text style={TYPOGRAPHY.caption}>
            Physical checkout and deposit settlement are tracked separately. Open a stay for its
            audit history and settlement record.
          </Text>
        </AppCard>
      )}
      <AppInput
        label="Search"
        placeholder="Tenant, room or bed"
        value={search}
        onChangeText={setSearch}
      />
      {!ready && !failure && <LoadingView message="Loading stays…" />}
      {ready && visible.length === 0 && (
        <EmptyState
          iconName="calendar-outline"
          title="No matching stays"
          message="Try another date or filter."
        />
      )}
      {visible.map((b) => (
        <AppCard key={b.id} style={{ gap: 8 }} onPress={() => setSelected(b.id)}>
          <View style={styles.row}>
            <Text style={[TYPOGRAPHY.h3, { flexShrink: 1 }]}>{label(b)}</Text>
            <StatusBadge
              tone={
                b.status === 'NOTICE_GIVEN'
                  ? b.noticeApproved
                    ? overdue.includes(b)
                      ? 'error'
                      : 'success'
                    : 'warning'
                  : b.status === 'CHECKED_OUT'
                    ? 'neutral'
                    : b.status === 'PENDING'
                      ? 'brand'
                      : 'success'
              }
              label={
                b.status === 'NOTICE_GIVEN'
                  ? b.noticeApproved
                    ? overdue.includes(b)
                      ? 'Overdue'
                      : 'Accepted'
                    : 'Pending Review'
                  : b.status === 'CHECKED_OUT'
                    ? 'Checked Out'
                    : b.status === 'PENDING'
                      ? 'Reserved'
                      : 'Active'
              }
            />
          </View>
          <Text style={TYPOGRAPHY.caption}>
            {address(b) ? address(b) + ' · ' : ''}
            {formatINR(b.agreedMonthlyRent)}/mo
          </Text>
          {status === 'NOTICE_GIVEN' && b.expectedCheckOutDate ? (
            <>
              <Text style={TYPOGRAPHY.body}>
                Departure · {formatDateShort(b.expectedCheckOutDate)}
              </Text>
              <Text style={TYPOGRAPHY.label}>
                {b.noticeApproved
                  ? 'Expected vacancy · ' + formatDateShort(followingDay(b.expectedCheckOutDate))
                  : 'Pending review'}
              </Text>
            </>
          ) : (
            <Text style={TYPOGRAPHY.body}>
              {b.actualCheckOutDate
                ? 'Checked out · ' + formatDateShort(b.actualCheckOutDate)
                : 'Joining date · ' + formatDateShort(b.checkInDate)}
            </Text>
          )}
          {b.status === 'CHECKED_OUT' && <Detail label="Deposit Status">{b.depositStatus}</Detail>}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            <Text style={styles.link}>View Details</Text>
            <Ionicons name="chevron-forward" size={14} color={PALETTE.brandDark} />
          </View>
        </AppCard>
      ))}
    </AppScreen>
  );
}

function VacancyCalendar({
  month,
  day,
  vacancies,
  departures,
  setMonth,
  setDay,
  expand,
}: {
  month: string;
  day: string;
  vacancies: BookingItem[];
  departures: boolean;
  setMonth: (month: string) => void;
  setDay: (day: string) => void;
  expand: boolean;
}) {
  const first = new Date(month + '-01T00:00:00Z');
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const move = (step: number) => {
    first.setUTCMonth(first.getUTCMonth() + step);
    setMonth(first.toISOString().slice(0, 7));
  };
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          onPress={() => move(-1)}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="chevron-back" size={20} color={PALETTE.primary} />
        </Pressable>
        <Text style={[TYPOGRAPHY.h3, { flex: 1, minWidth: 0, textAlign: 'center' }]}>
          {first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => move(1)}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-forward" size={20} color={PALETTE.primary} />
        </Pressable>
      </View>
      {expand && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((name) => (
            <Text key={name} style={[TYPOGRAPHY.caption, { width: '14.28%', textAlign: 'center', paddingVertical: 4 }]}>
              {name}
            </Text>
          ))}
          {Array.from({ length: days + offset }, (_, index) => {
            const n = index - offset + 1;
            if (n < 1) return <View key={n} style={{ width: '14.28%' }} />;
            const date = month + '-' + String(n).padStart(2, '0');
            const count = vacancies.filter(
              (b) =>
                (departures ? b.expectedCheckOutDate : followingDay(b.expectedCheckOutDate!)) ===
                date
            ).length;
            return (
              <Pressable
                key={n}
                accessibilityRole="button"
                accessibilityLabel={
                  date + ', ' + count + (departures
                    ? count === 1 ? ' move-out' : ' move-outs'
                    : count === 1 ? ' expected vacancy' : ' expected vacancies')
                }
                accessibilityState={{ selected: date === day }}
                onPress={() => setDay(date === day ? '' : date)}
                style={{
                  width: '14.28%',
                  minHeight: 44,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: date === day ? '#635BFF' : count ? '#D1FAE5' : '#FFFFFF',
                }}
              >
                <Text style={[TYPOGRAPHY.body, { color: date === day ? '#FFFFFF' : '#111827' }]}>
                  {n}
                </Text>
                {count > 0 && (
                  <Text style={{ fontSize: 11, color: date === day ? '#FFFFFF' : '#002113' }}>
                    +{count}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </>
  );
}

type Stage = (typeof pages)[number]['value'];

function StayActions({
  booking: b,
  data: d,
  onDone,
  lock,
  onSaving,
}: {
  onSaving: (value: boolean) => void;
  lock: React.MutableRefObject<boolean>;
  booking: BookingItem;
  data: StayDetails;
  onDone: (next: Stage) => Promise<void>;
}) {
  const { checkoutBooking, giveBookingNotice } = usePortalData();
  const [checkoutDate, setCheckoutDate] = useState(indiaToday());
  const [inspection, setInspection] = useState<string[]>([]);
  const [immediate, setImmediate] = useState(false);
  const [date, setDate] = useState(b.expectedCheckOutDate || indiaToday());
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>();
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [items, setItems] = useState<StayDetails['deductions']>(d.deductions ?? []);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>, next: Stage) => {
    if (lock.current) return;
    lock.current = true;
    onSaving(true);
    setError('');
    setBusy(true);
    try {
      await action();
      await onDone(next);
    } catch (e) {
      setConfirmed(false);
      setError(
        e instanceof Error ? e.message : 'Unable to update this stay. Refresh before retrying.'
      );
    } finally {
      lock.current = false;
      onSaving(false);
      setBusy(false);
    }
  };
  const total = items.reduce((sum, item) => sum + item.amountPaise, 0);
  const refundable = d.refundableDepositPaise ?? d.depositPaise;
  const held = b.depositStatus === 'PAID' ? refundable : 0;
  const methodField = (
    <>
      <Text style={TYPOGRAPHY.label}>Payment Method</Text>
      <FilterChips<PaymentMethod | ''> branded
        options={[
          { value: 'UPI_MANUAL', label: 'UPI' },
          { value: 'BANK_TRANSFER', label: 'Bank transfer' },
          { value: 'CASH', label: 'Cash' },
          { value: 'NEFT', label: 'NEFT' },
          { value: 'IMPS', label: 'IMPS' },
        ]}
        selectedValue={paymentMethod ?? ''}
        onSelect={(method) => {
          setPaymentMethod(method || undefined);
          setConfirmed(false);
        }}
      />
    </>
  );
  const referenceField = (
    <AppInput
      testID="owner-stay-reference"
      maxLength={120}
      label="Transaction / receipt reference"
      value={reference}
      onChangeText={(value) => {
        setReference(value);
        setConfirmed(false);
      }}
    />
  );
  const noteField = (
    <AppInput
      label="Owner Remarks"
      value={notes}
      onChangeText={(value) => {
        setNotes(value);
        setConfirmed(false);
      }}
      multiline
      maxLength={300}
    />
  );
  const confirmation = (label: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Text style={[TYPOGRAPHY.body, { flex: 1 }]}>{label}</Text>
      <Switch value={confirmed} onValueChange={setConfirmed} accessibilityLabel={label} />
    </View>
  );
  const changed = date !== b.expectedCheckOutDate;
  const validDeparture = validDay(date) && date >= b.checkInDate && date >= indiaToday();
  const validCheckout =
    validDay(checkoutDate) && checkoutDate >= b.checkInDate && checkoutDate <= indiaToday();
  const checks = [
    'Room and wardrobe inspected',
    'Bed, mattress and locker checked',
    'Keys and access cards returned',
  ];
  const paidOut = d.refundPaise === 0 || !!d.refundReference;
  const balanceReceived = d.additionalDuePaise === 0 || !!d.settlementCreditReference;
  return (
    <>
      {b.status === 'NOTICE_GIVEN' && (
        <AppCard style={styles.card}>
          <View style={styles.row}>
            <Text style={TYPOGRAPHY.h3}>
              {d.ownerInitiated ? 'Owner Removal' : 'Notice Information'}
            </Text>
            <StatusBadge label={d.noticeApproved ? 'Accepted' : 'Pending Review'} tone="tint" />
          </View>
          <Detail label={d.noticeApproved ? 'Accepted Move-Out Date' : 'Requested Move-Out'}>
            {formatDateShort(b.expectedCheckOutDate)}
          </Detail>
          {d.noticeApproved && b.expectedCheckOutDate && (
            <Detail label="Expected Vacancy">
              {formatDateShort(followingDay(b.expectedCheckOutDate))}
            </Detail>
          )}
          {d.noticeSubmittedDate && (
            <Detail label="Notice Submitted">{formatDateShort(d.noticeSubmittedDate)}</Detail>
          )}
          {d.noticeDueDate && (
            <Detail label="Submission Deadline">{formatDateShort(d.noticeDueDate)}</Detail>
          )}
          {d.accommodation && (
            <Detail label="Applicable Policy">
              {d.accommodation.noticePeriodDays
                ? d.accommodation.noticePeriodDays + ' days'
                : 'One calendar month'}
            </Detail>
          )}
          {d.noticeDueDate && d.noticeSubmittedDate && (
            <Detail label="Notice Compliance">
              {d.noticeSubmittedDate > d.noticeDueDate ? 'Late Notice' : 'On Time'}
            </Detail>
          )}
          {!!d.notes && <Detail label="Remarks">{d.notes}</Detail>}
          <Text style={TYPOGRAPHY.caption}>
            The bed stays occupied until physical checkout is confirmed.
          </Text>
        </AppCard>
      )}
      <StayFinances booking={b} stay={d} />
      {error ? <ErrorBanner message={error} onDismiss={() => setError('')} /> : null}
      <AppCard style={{ gap: 12 }}>
        {b.status === 'PENDING' ? (
          <>
            <Text style={TYPOGRAPHY.h2}>
              Payment Pending · {currency(d.joiningRentPaise + d.depositPaise)}
            </Text>
            {!d.joiningConfirmed && (
              <Text style={TYPOGRAPHY.label}>
                Awaiting tenant confirmation of the date and amounts.
              </Text>
            )}
            <Text style={TYPOGRAPHY.body}>
              This bed is reserved. Verify the full joining payment before activating the stay.
            </Text>
            {methodField}
            {referenceField}
            {confirmation('I verified the full amount received.')}
            <AppButton
              label="Confirm Payment & Activate"
              disabled={!d.joiningConfirmed || !confirmed || !paymentMethod || !reference.trim()}
              loading={busy}
              onPress={() =>
                paymentMethod &&
                run(
                  () => pgApi.activateStay(b.id, { reference: reference.trim(), paymentMethod }),
                  'ACTIVE'
                )
              }
            />
          </>
        ) : b.status === 'ACTIVE' ? (
          <>
            <Text style={TYPOGRAPHY.h2}>Remove Tenant</Text>
            <Text style={TYPOGRAPHY.label}>Removal Timing</Text>
            <FilterChips branded
              selectedValue={immediate ? 'now' : 'scheduled'}
              options={[
                { label: 'Scheduled Removal', value: 'scheduled' },
                { label: 'Immediate Removal', value: 'now' },
              ]}
              onSelect={(v) => {
                setImmediate(v === 'now');
                setConfirmed(false);
                if (v === 'now') setDate(indiaToday());
              }}
            />
            <Text style={TYPOGRAPHY.body}>
              The tenant receives a departure notice. The bed stays occupied until checkout.
            </Text>
            {immediate ? (
              <Detail label="Effective Today">{formatDateShort(date)}</Detail>
            ) : (
              <AppInput
                label="Scheduled Departure Date (YYYY-MM-DD)"
                value={date}
                onChangeText={(value) => {
                  setDate(value);
                  setConfirmed(false);
                }}
                maxLength={10}
              />
            )}
            {!validDeparture && (
              <Text style={TYPOGRAPHY.caption}>
                Choose a valid date on or after today and the joining date.
              </Text>
            )}
            <AppInput
              label="Reason for Removal"
              value={reason}
              onChangeText={(v) => {
                setReason(v);
                setConfirmed(false);
              }}
              maxLength={250}
            />
            {noteField}
            <Text style={TYPOGRAPHY.caption}>{notes.length} / 300 · Owner remarks required</Text>
            {validDeparture && !!reason.trim() && (
              <View style={styles.warning}>
                <Text style={TYPOGRAPHY.h3}>Tenant Notification Preview</Text>
                <Text style={TYPOGRAPHY.body}>
                  Departure scheduled for {formatDateShort(date)} · {reason.trim()}
                </Text>
              </View>
            )}
            {confirmation('Confirm removal notice')}
            <AppButton
              label="Send Removal Notice"
              disabled={!validDeparture || !confirmed || !reason.trim() || !notes.trim()}
              loading={busy}
              onPress={() =>
                run(
                  () =>
                    giveBookingNotice(b.id, {
                      expectedCheckOutDate: date,
                      notes: reason.trim() + ' · ' + notes.trim(),
                    }),
                  'NOTICE_GIVEN'
                )
              }
            />
          </>
        ) : b.status === 'NOTICE_GIVEN' ? (
          <>
            {!d.noticeApproved ? (
              <>
                <Text style={TYPOGRAPHY.h2}>{changed ? 'Review Date Change' : 'Notice Review'}</Text>
                {changed && <Detail label="Originally requested date">{formatDateShort(b.expectedCheckOutDate)}</Detail>}
                <AppInput
                  label="Move-Out Date (YYYY-MM-DD)"
                  value={date}
                  onChangeText={(v) => {
                    setDate(v);
                    setConfirmed(false);
                  }}
                  maxLength={10}
                />
                {!validDeparture ? (
                  <Text style={TYPOGRAPHY.caption}>
                    Enter a date on or after today and the joining date.
                  </Text>
                ) : (
                  <Detail label="Proposed Expected Vacancy">
                    {formatDateShort(followingDay(date))}
                  </Detail>
                )}
                {noteField}
                {changed && (
                  <Text style={TYPOGRAPHY.caption}>
                    Explain the change in your remarks. Approval changes the scheduled departure and
                    vacancy forecast immediately, without a separate tenant confirmation.
                  </Text>
                )}
                {changed && <AppButton variant="outline" label="Restore Requested Date" disabled={busy}
                  onPress={() => {setDate(b.expectedCheckOutDate ?? ''); setConfirmed(false);}} />}
                {confirmation('Confirm the departure date and notice approval.')}
                <AppButton
                  label={changed ? 'Approve Revised Date' : 'Accept Notice'}
                  disabled={!confirmed || !validDeparture || (changed && !notes.trim())}
                  loading={busy}
                  onPress={() =>
                    run(
                      () =>
                        pgApi.reviewNotice(b.id, {
                          expectedCheckOutDate: date,
                          notes: notes.trim(),
                        }),
                      'NOTICE_GIVEN'
                    )
                  }
                />
              </>
            ) : (
              <>
                <Text style={TYPOGRAPHY.h2}>Complete Checkout</Text>
                <Detail label="Scheduled Departure">
                  {formatDateShort(b.expectedCheckOutDate)}
                </Detail>
                <Detail label="Current Bed State">Occupied</Detail>
                <AppInput
                  label="Actual Checkout Date (YYYY-MM-DD)"
                  value={checkoutDate}
                  onChangeText={(v) => {
                    setCheckoutDate(v);
                    setConfirmed(false);
                  }}
                  maxLength={10}
                />
                {!validCheckout && (
                  <Text style={TYPOGRAPHY.caption}>Use a date between check-in and today.</Text>
                )}
                <Text style={TYPOGRAPHY.h3}>Room & Bed Inspection</Text>
                {checks.map((label) => (
                  <View key={label} style={styles.row}>
                    <Text style={[TYPOGRAPHY.body, { flex: 1 }]}>{label}</Text>
                    <Switch
                      accessibilityLabel={label}
                      value={inspection.includes(label)}
                      onValueChange={(v) => {
                        setInspection((prev) =>
                          v ? [...new Set([...prev, label])] : prev.filter((s) => s !== label)
                        );
                        setConfirmed(false);
                      }}
                    />
                  </View>
                ))}
                {noteField}
                <View style={styles.line} />
                <Text style={TYPOGRAPHY.h3}>Final Checkout Review</Text>
                <Text style={TYPOGRAPHY.body}>
                  Confirm only after the tenant leaves. Physical checkout releases the bed. Record
                  deductions and any refund separately.
                </Text>
                {confirmation(
                  'The tenant has left, keys were returned and the room and bed were inspected.'
                )}
                <AppButton
                  label="Confirm Physical Checkout"
                  loading={busy}
                  disabled={!confirmed || !validCheckout || inspection.length !== checks.length}
                  onPress={() =>
                    run(
                      () =>
                        checkoutBooking(b.id, {
                          actualCheckOutDate: checkoutDate,
                          notes: notes.trim(),
                        }),
                      'CHECKED_OUT'
                    )
                  }
                />
              </>
            )}
          </>
        ) : (
          <>
            <Text style={TYPOGRAPHY.caption}>
              Physical checkout recorded · {formatDateShort(b.actualCheckOutDate)}
            </Text>
            <Text style={TYPOGRAPHY.h2}>
              {d.settled
                ? paidOut && balanceReceived
                  ? 'Final Settlement Receipt'
                  : 'Final Settlement'
                : 'Itemized Deductions'}
            </Text>
            {d.settled && (
              <>
                <StatusBadge
                  label={
                    !balanceReceived
                      ? 'Balance Due'
                      : !paidOut
                        ? 'Refund Pending'
                        : 'Settlement Completed'
                  }
                  tone="tint"
                />
                <Detail label="Security Deposit">{currency(d.depositPaise)}</Detail>
                <Detail label="Total Deductions">{currency(total)}</Detail>
                <Detail label="Eligible Refundable Deposit">{currency(refundable)}</Detail>
                <Detail label="Stay Period">
                  {formatDateShort(b.checkInDate)} – {formatDateShort(b.actualCheckOutDate)}
                </Detail>
                <Text style={TYPOGRAPHY.h3}>Applied Deductions</Text>
              </>
            )}
            {items.map((item, i) => (
              <View key={i} style={{ gap: 4 }}>
                <Text style={TYPOGRAPHY.body}>
                  {item.reason} · {currency(item.amountPaise)}
                </Text>
                {!d.settled && (
                  <AppButton
                    label="Delete"
                    disabled={busy}
                    variant="outline"
                    onPress={() => {
                      setItems(items.filter((_, idx) => idx !== i));
                      setConfirmed(false);
                    }}
                  />
                )}
              </View>
            ))}
            {!d.settled && b.depositStatus === 'REFUNDED' ? (
              <Text style={TYPOGRAPHY.body}>
                The deposit is already marked refunded. No further settlement can be recorded.
              </Text>
            ) : !d.settled ? (
              <>
                <Text style={TYPOGRAPHY.caption}>
                  Eligible refundable balance · {currency(held)}
                </Text>
                <AppInput
                  testID="owner-deduction-reason"
                  label="Deduction reason"
                  maxLength={250}
                  value={reason}
                  onChangeText={(v) => {
                    setReason(v);
                    setConfirmed(false);
                  }}
                />
                <AppInput
                  testID="owner-deduction-amount"
                  label="Amount (₹)"
                  value={amount}
                  onChangeText={(v) => {
                    setAmount(v);
                    setConfirmed(false);
                  }}
                  keyboardType="decimal-pad"
                />
                <AppButton
                  label="Add Deduction Item"
                  variant="outline"
                  disabled={busy || items.length >= 100 || !reason.trim() || !paise(amount)}
                  onPress={() => {
                    setItems([...items, { reason: reason.trim(), amountPaise: paise(amount) }]);
                    setReason('');
                    setAmount('');
                    setConfirmed(false);
                  }}
                />
                {!!amount && !paise(amount) && (
                  <Text style={TYPOGRAPHY.caption}>
                    Enter a positive amount with at most two decimal places.
                  </Text>
                )}
                <View style={styles.line} />
                <Text style={TYPOGRAPHY.h3}>Settlement Breakdown</Text>
                <Detail label="Eligible Refundable Balance">{currency(held)}</Detail>
                <Detail label="Total Itemized Deductions">{currency(total)}</Detail>
                <Text style={TYPOGRAPHY.h3}>
                  {total > held ? 'Estimated extra due' : 'Estimated net refund'} ·{' '}
                  {currency(Math.abs(held - total))}
                </Text>
                {noteField}
                {confirmation('I reviewed the deductions and final balance.')}
                <AppButton
                  label="Record Final Settlement"
                  disabled={!confirmed || !!reason || !!amount}
                  loading={busy}
                  onPress={() =>
                    run(
                      () => pgApi.settleStay(b.id, { deductions: items, notes: notes.trim() }),
                      'CHECKED_OUT'
                    )
                  }
                />
              </>
            ) : (
              <>
                <Text style={TYPOGRAPHY.body}>Total Deductions · {currency(total)}</Text>
                {d.additionalDuePaise > 0 ? (
                  d.settlementCreditReference ? (
                    <>
                      <Text style={TYPOGRAPHY.h3}>
                        Additional Amount Received · {currency(d.additionalDuePaise)}
                      </Text>
                      <Text style={TYPOGRAPHY.body}>
                        {d.settlementCreditMethod} · {d.settlementCreditReference}
                      </Text>
                    </>
                  ) : (
                    <>
                      <Text style={TYPOGRAPHY.h3}>
                        Additional Due · {currency(d.additionalDuePaise)}
                      </Text>
                      {methodField}
                      {referenceField}
                      {confirmation('I verified the additional amount received.')}
                      <AppButton
                        label="Record Settlement Payment"
                        disabled={!confirmed || !paymentMethod || !reference.trim()}
                        loading={busy}
                        onPress={() =>
                          paymentMethod &&
                          run(
                            () =>
                              pgApi.recordSettlementCredit(b.id, {
                                reference: reference.trim(),
                                paymentMethod,
                                amountPaise: d.additionalDuePaise,
                              }),
                            'CHECKED_OUT'
                          )
                        }
                      />
                    </>
                  )
                ) : (
                  <Text style={TYPOGRAPHY.h3}>Net Refund · {currency(d.refundPaise)}</Text>
                )}
                {d.refundReference ? (
                  <>
                    {d.history?.filter(event => event.event === 'Deposit refund recorded').map(event => (
                      <Detail key={event.recordedAt} label="Refund recorded">{new Date(event.recordedAt).toLocaleString('en-IN')}</Detail>
                    ))}
                    <Detail label="Refund Paid">{currency(d.refundPaise)}</Detail>
                    <Text selectable style={TYPOGRAPHY.body}>
                      Payout Reference · {d.refundReference}
                    </Text>
                  </>
                ) : d.refundPaise > 0 ? (
                  <>
                    <Text style={TYPOGRAPHY.h3}>Refund Payout</Text>
                    <Text style={TYPOGRAPHY.caption}>Enter the payout reference or UTR for the completed refund. This records the payment and does not transfer funds.</Text>
                    {referenceField}
                    {confirmation('I verified the refund has already been paid.')}
                    <AppButton
                      label="Record Refund"
                      disabled={!confirmed || !reference.trim()}
                      loading={busy}
                      onPress={() =>
                        run(
                          () => pgApi.recordRefund(b.id, { reference: reference.trim() }),
                          'CHECKED_OUT'
                        )
                      }
                    />
                  </>
                ) : null}
              </>
            )}
          </>
        )}
      </AppCard>
      <StayLog stay={d} booking={b} />
    </>
  );
}
