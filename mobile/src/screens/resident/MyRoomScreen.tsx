import Bike from 'lucide-react-native/icons/bike';
import Armchair from 'lucide-react-native/icons/armchair';
import Droplets from 'lucide-react-native/icons/droplets';
import WashingMachine from 'lucide-react-native/icons/washing-machine';
import Bath from 'lucide-react-native/icons/bath';
import Wind from 'lucide-react-native/icons/wind';
import Wifi from 'lucide-react-native/icons/wifi';
import Zap from 'lucide-react-native/icons/zap';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import ArrowUpDown from 'lucide-react-native/icons/arrow-up-down';
import Dumbbell from 'lucide-react-native/icons/dumbbell';
import Utensils from 'lucide-react-native/icons/utensils';
import Flame from 'lucide-react-native/icons/flame';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Snowflake from 'lucide-react-native/icons/snowflake';
import Tv from 'lucide-react-native/icons/tv';
import BookOpen from 'lucide-react-native/icons/book-open';
import Phone from 'lucide-react-native/icons/phone';
import MapPin from 'lucide-react-native/icons/map-pin';
import BedDouble from 'lucide-react-native/icons/bed-double';
import DoorOpen from 'lucide-react-native/icons/door-open';
import React, { useState } from 'react';
import { Linking, Pressable, View, Text } from 'react-native';
import { usePortalData } from '../../context/PortalDataContext';
import { formatDateShort as date, normalizePropertyAmenities } from '../../utils/displayFormatters';
import { colors, Page, t, money, Link, Pair, Badge, Button, Sheet, Item, useCompactLayout, useTenantNav } from './TenantUI';

function amenityIcon(label: string) {
  if (/wi-?fi|internet|broadband/i.test(label)) return Wifi;
  if (/power\s*backup|generator|inverter|electricity|ups/i.test(label)) return Zap;
  if (/air condition|\bac\b/i.test(label)) return Wind;
  if (/bath|washroom|toilet/i.test(label)) return Bath;
  if (/laundry|washing/i.test(label)) return WashingMachine;
  if (/water|ro\b|drinking|purifier/i.test(label)) return Droplets;
  if (/furnish|wardrobe|bed|mattress|chair/i.test(label)) return Armchair;
  if (/bike|parking|two.?wheeler|car/i.test(label)) return Bike;
  if (/cctv|security|guard|biometric/i.test(label)) return ShieldCheck;
  if (/lift|elevator/i.test(label)) return ArrowUpDown;
  if (/gym|fitness/i.test(label)) return Dumbbell;
  if (/food|meal|mess|kitchen|tiffin|dining/i.test(label)) return Utensils;
  if (/geyser|hot\s*water|heater/i.test(label)) return Flame;
  if (/housekeep|clean/i.test(label)) return Sparkles;
  if (/fridge|refrigerator/i.test(label)) return Snowflake;
  if (/\btv\b|television/i.test(label)) return Tv;
  if (/study|desk|library/i.test(label)) return BookOpen;
}

export function MyRoomScreen() {
  const {
    assignedRoom: room,
    rentRevisions,
    respondRentRevision,
    mutating,
    bookings,
  } = usePortalData();
  const compact = useCompactLayout();
  const [amenities, setAmenities] = useState(false);
  const nav = useTenantNav();
  const pending = bookings.find((b) => b.status === 'PENDING');
  if (!room)
    return (
      <Page>
        <Text style={t.heading}>My Room</Text>
        <View style={t.card}>
          <Text style={t.title}>{pending ? 'Your bed is reserved' : 'No Room Assigned'}</Text>
          {pending && (
            <Item
              onPress={() => nav.navigate('Stay', { bookingId: pending.id, view: 'Agreement' })}
            >
              Review Financial Terms
            </Item>
          )}
        </View>
        <PastStays />
      </Page>
    );
  const features = [
    room.hasAttachedBathroom ? 'Attached Bath' : '',
    room.hasBalcony ? 'Balcony' : '',
  ].filter(Boolean);
  const chips = normalizePropertyAmenities(room.propertyAmenities);
  const property = (
    <View style={t.list}>
      <View style={[t.card, { flexDirection: 'row', alignItems: 'flex-start', gap: 12 }]}>
        <View style={t.icon}>
          <MapPin color={colors.primary} size={20} />
        </View>
        <View style={t.col}>
          <Text style={t.title}>{room.propertyName}</Text>
          <Text style={t.muted}>{room.propertyAddress}</Text>
        </View>
      </View>
      <View style={t.row}>
        <Text style={t.subheading}>Included Amenities</Text>
        {!amenities && <Link onPress={() => setAmenities(true)}>View All</Link>}
      </View>
      {chips.length ? (
        <View
          testID="property-amenities-list"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        >
          {chips.map((label) => {
            const Icon = amenityIcon(label);
            return (
              <View
                key={label}
                style={[
                  t.card,
                  t.center,
                  {
                    flexBasis: compact || amenities ? '46%' : '30%',
                    flexGrow: 1,
                    padding: 12,
                    borderRadius: 12,
                    gap: 6,
                  },
                ]}
              >
                {Icon && <Icon color={colors.link} size={20} />}
                <Text style={[t.value, { textAlign: 'center', fontSize: 12 }]}>{label}</Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={t.muted}>No amenities listed.</Text>
      )}
      <View style={t.card}>
        <View style={t.row}>
          <View style={t.col}>
            <Text style={t.small}>Property Owner Contact</Text>
            <Text selectable style={t.title}>
              {room.ownerBusinessName}
            </Text>
            <Text selectable style={t.link}>
              {room.ownerPhone}
            </Text>
          </View>
          {room.ownerPhone ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Call property owner"
              hitSlop={6}
              onPress={() => void Linking.openURL(`tel:${room.ownerPhone}`).catch(() => {})}
              style={{
                width: 48,
                height: 48,
                borderRadius: 24,
                backgroundColor: colors.tint,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Phone color={colors.link} size={20} />
            </Pressable>
          ) : null}
        </View>
        {room.propertyEmergencyContact && (
          <>
            <View style={t.line} />
            <Pair label="Emergency contact">{room.propertyEmergencyContact}</Pair>
          </>
        )}
      </View>
    </View>
  );
  return (
    <Page>
      <View style={t.row}>
        <View style={t.col}>
          <Text style={t.heading}>My Room</Text>
          <Text style={t.muted}>Assigned accommodation & stay details</Text>
        </View>
        <Badge tone={room.bookingStatus === 'ACTIVE' ? 'good' : 'wait'}>
          {room.bookingStatus === 'ACTIVE' ? 'Active Stay' : room.bookingStatus.replace('_', ' ')}
        </Badge>
      </View>
      <View style={t.card}>
        <View style={compact ? t.list : t.row}>
          <View style={[t.info, !compact && t.col]}>
            <View style={t.row}>
              <DoorOpen color={colors.link} size={18} />
              <Text style={[t.small, { color: colors.link }]}>Room Number</Text>
            </View>
            <Text style={[t.heading, { color: colors.link }]}>Room {room.roomNumber}</Text>
          </View>
          <View style={[t.info, !compact && t.col, { backgroundColor: colors.primary }]}>
            <View style={t.row}>
              <BedDouble color="#fff" size={18} />
              <Text style={[t.small, { color: '#fff' }]}>Assigned Bed</Text>
            </View>
            <Text style={[t.heading, { color: '#fff' }]}>Bed {room.bedNumber}</Text>
          </View>
        </View>
        <View style={t.line} />
        <View style={{ gap: 12 }}>
          <View style={[t.row, { alignItems: 'flex-start' }]}>
            <View style={t.col}>
              <Text style={t.small}>Floor</Text>
              <Text style={t.value}>{room.floorNumber ?? '—'}</Text>
            </View>
            <View style={t.col}>
              <Text style={t.small}>Room Type</Text>
              <Text style={t.value}>{room.roomType?.replace(/_/g, ' ') ?? '—'}</Text>
            </View>
          </View>
          <View style={[t.row, { alignItems: 'flex-start' }]}>
            <View style={t.col}>
              <Text style={t.small}>Monthly Rent</Text>
              <Text style={t.value}>{money(room.agreedMonthlyRent)}</Text>
            </View>
            <View style={t.col}>
              <Text style={t.small}>Joining Date</Text>
              <Text style={t.value}>{date(room.checkInDate)}</Text>
            </View>
          </View>
        </View>
        {features.length > 0 && <Text style={t.small}>{features.join(' | ')}</Text>}
        {room.expectedCheckOutDate && (
          <Pair label="Planned Departure">{date(room.expectedCheckOutDate)}</Pair>
        )}
      </View>
      {property}
      <Text style={t.subheading}>Manage Stay</Text>
      <View style={t.card}>
        <Item
          onPress={() => nav.navigate('Stay', { bookingId: room.bookingId, view: 'Agreement' })}
        >
          Financial Terms
        </Item>
        <Item onPress={() => nav.navigate('Stay', { bookingId: room.bookingId, view: 'Deposit' })}>
          Security Deposit
        </Item>
        <Item onPress={() => nav.navigate('Stay', { bookingId: room.bookingId, view: 'Notice' })}>
          {room.expectedCheckOutDate ? 'Move-Out Status' : 'Request to Leave PG'}
        </Item>
      </View>
      {rentRevisions.length > 0 && (
        <Text style={t.title}>
          {rentRevisions.some((r) => r.status === 'PENDING_RESIDENT_ACCEPTANCE')
            ? 'Pending Rent Revision Proposals'
            : 'Rent Revision History'}
        </Text>
      )}
      {rentRevisions.map((r) => (
        <View key={r.id} style={t.card}>
          <Pair label="Previous rent">{money(r.previousMonthlyRent)}</Pair>
          <Pair label="Proposed rent">{money(r.proposedMonthlyRent)}</Pair>
          <Pair label="Effective">{date(r.effectiveDate)}</Pair>
          <Text style={t.body}>{r.reason}</Text>
          {r.status === 'PENDING_RESIDENT_ACCEPTANCE' ? (
            <>
              {[true, false].map((accept) => (
                <Button
                  key={String(accept)}
                  testID={(accept ? 'accept' : 'reject') + '-revision-' + r.id}
                  disabled={mutating}
                  secondary={!accept}
                  onPress={() =>
                    void respondRentRevision(r.id, {
                      accept,
                      remarks: accept ? 'Agreed by resident' : 'Declined by resident',
                    }).catch(() => {})
                  }
                >
                  {accept ? 'Accept' : 'Decline'}
                </Button>
              ))}
            </>
          ) : (
            <Badge>{r.status.replace(/_/g, ' ')}</Badge>
          )}
        </View>
      ))}
      <PastStays />
      {amenities && (
        <Sheet title="Property & Amenities" close={() => setAmenities(false)}>
          {property}
          <View style={t.card}>
            <Text style={t.title}>Your Room Features</Text>
            <Text style={t.body}>
              {room.roomType} · Floor {room.floorNumber} · Room {room.roomNumber}
            </Text>
            <Text style={t.muted}>{features.join(' · ')}</Text>
          </View>
        </Sheet>
      )}
    </Page>
  );
}
export function PastStays() {
  const { bookings, bookingsMeta, fetchBookings } = usePortalData();
  const nav = useTenantNav();
  const past = bookings.filter((b) => b.status === 'CHECKED_OUT');
  return (
    <>
      {past.length > 0 && (
        <View style={t.card}>
          <Text style={t.title}>Past Stay Records</Text>
          {past.map((b) => (
            <Item
              key={b.id}
              onPress={() => nav.navigate('Stay', { bookingId: b.id, view: 'History' })}
            >
              {date(b.checkInDate)} – {date(b.actualCheckOutDate)}
            </Item>
          ))}
        </View>
      )}
      {bookingsMeta.hasNext && (
        <Link onPress={() => fetchBookings({ page: bookingsMeta.page + 1, append: true })}>
          More stays
        </Link>
      )}
    </>
  );
}
