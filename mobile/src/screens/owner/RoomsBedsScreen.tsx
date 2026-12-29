import React, { useMemo, useState } from 'react';
import { pgApi } from '../../api/pgApi';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { OwnerTabParamList } from '../../navigation/OwnerNavigator';
import { Alert, Pressable, Switch, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PALETTE } from '../../theme/colors';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { FilterChips } from '../../components/FilterChips';
import { LoadingView } from '../../components/LoadingView';
import { ManagementHeader, ManagementSearch, SummaryRow, useDetailStays } from './ManagementControls';
import { StatusBadge } from '../../components/StatusBadge';
import { usePortalData } from '../../context/PortalDataContext';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { BedStatus, SharingType } from '../../types/domain';
import { formatDateShort, formatINR } from '../../utils/displayFormatters';

const SHARING_OPTIONS: { value: SharingType; label: string }[] = [
  { value: 'SINGLE', label: 'Single' },
  { value: 'DOUBLE', label: 'Double' },
  { value: 'TRIPLE', label: 'Triple' },
  { value: 'FOUR_SHARING', label: '4 Sharing' },
  { value: 'DORMITORY', label: 'Dorm' },
];

export const RoomsBedsScreen: React.FC = () => {
  const {
    selectedProperty, bookings, residents,
    dashboardStats,
    rooms,
    roomsMeta,
    loading,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
    fetchRooms,
    createRoom,
    addBed,
    updateBedStatus,
    deleteBed,
  } = usePortalData();

  const navigation = useNavigation<BottomTabNavigationProp<OwnerTabParamList>>();
  const [roomId,setRoomId] = useState('');
  const detail = rooms.find(room=>room.id===roomId);
  const detailStays = useDetailStays(selectedProperty?.id, bookings, !!detail);
  const [editing,setEditing] = useState('');
  const [saving,setSaving] = useState(false);
  const [attached,setAttached] = useState(false);
  const [balcony,setBalcony] = useState(false);
  const [vacanciesOnly,setVacanciesOnly] = useState(false);
  const [selectedFloor, setSelectedFloor] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddRoom, setShowAddRoom] = useState(false);

  const [roomNumber, setRoomNumber] = useState('');
  const [floorNumber, setFloorNumber] = useState('1');
  const [sharingType, setSharingType] = useState<SharingType>('DOUBLE');
  const [baseRent, setBaseRent] = useState('');
  const [newBedCodes, setNewBedCodes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const {params} = useRoute<RouteProp<OwnerTabParamList,'RoomsBeds'>>();
  React.useEffect(() => {
    if (!params?.action) return;
    const vacant = params.action === 'vacant';
    setVacanciesOnly(vacant);
    setFeedback(null);
    setFloorNumber('1');
    setSharingType('DOUBLE');
    setRoomId('');
    setEditing('');
    setRoomNumber('');
    setBaseRent('');
    setAttached(false);
    setBalcony(false);
    setShowAddRoom(!vacant);
    navigation.setParams({action:undefined});
  }, [params?.action,navigation]);

  const floorOptions = useMemo(() => {
    const distinctFloors = Array.from(new Set(rooms.map((r) => r.floorNumber))).sort((a, b) => a - b);
    const items = [{ value: 'ALL', label: 'All Floors' }];
    distinctFloors.forEach((f) => items.push({ value: String(f), label: f === 0 ? 'Ground Floor' : `Floor ${f}` }));
    return items;
  }, [rooms]);

  const applyFilter = async (floorStr: string, query: string) => {
    await fetchRooms({
      floorNumber: floorStr === 'ALL' ? undefined : Number(floorStr),
      search: query.trim() || undefined,
      page: 0,
    });
  };

  const handleCreateRoom = async () => {
    const targetPropertyId = selectedProperty?.id;
    if (!targetPropertyId) {
      setFeedback('Create a PG property first before adding rooms.');
      return;
    }
    if (!roomNumber.trim()) {
      setFeedback('Enter a room number such as 101 or 204.');
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(baseRent) || Number(baseRent) <= 0 || !/^\d+$/.test(floorNumber)) {
      setFeedback('Enter a valid floor and monthly rent per bed.');
      return;
    }
    const payload = {
      propertyId: targetPropertyId,
      roomNumber: roomNumber.trim(),
      floorNumber: Number(floorNumber),
      sharingType,
      baseMonthlyRent: Number(baseRent),
      hasAttachedBathroom: attached,
      hasBalcony: balcony,
    };
    setSaving(true);
    try {
      if (editing) {
        await pgApi.updateRoom(editing,payload);
        await refreshAll();
      } else {
        const saved = await createRoom(payload);
        setRoomId(saved.id);
      }
    } catch(e) {
      setFeedback(e instanceof Error ? e.message : 'Unable to save room.');
      return;
    } finally { setSaving(false); }
    setFeedback('Room ' + payload.roomNumber + ' saved.');
    setEditing('');
    setBaseRent('');
    setAttached(false);
    setBalcony(false);
    setRoomNumber('');
    setShowAddRoom(false);
  };

  const handleAddBed = async (roomId: string) => {
    const code = (newBedCodes[roomId] || '').trim();
    if (!code) {
      setFeedback('Enter a bed code like 101-A before adding.');
      return;
    }
    await addBed(roomId, code);
    setNewBedCodes((prev) => ({ ...prev, [roomId]: '' }));
    setFeedback(`Added bed ${code}.`);
  };

  const toggleBedMaintenance = async (bedId: string, current: BedStatus) => {
    if (current === 'OCCUPIED' || current === 'RESERVED') {
      setFeedback('Occupied beds are released by checking out the tenant.');
      return;
    }
    const next: BedStatus = current === 'MAINTENANCE' ? 'VACANT' : 'MAINTENANCE';
    await updateBedStatus(bedId, next);
  };

  if (loading && rooms.length === 0) {
    return <LoadingView fullscreen message="Loading floor-wise rooms and bed occupancy..." />;
  }

  return (
    <AppScreen key={showAddRoom ? 'form' : detail?.id ?? 'list'} refreshing={refreshing} onRefresh={refreshAll}
      footer={showAddRoom && <AppButton label="Save Room" onPress={handleCreateRoom} loading={mutating || saving} testID="create-room-button" />}
      header={
      <ManagementHeader title={showAddRoom ? editing ? 'Edit Room' : 'Add Room' : detail ? 'Room Details' : 'Rooms & Beds'}
        subtitle={detail || showAddRoom ? selectedProperty?.name : dashboardStats ? dashboardStats.totalRooms+' Rooms · '+dashboardStats.totalBeds+' Total Beds' : undefined}
        back={showAddRoom ? () => {setEditing('');setShowAddRoom(false);setRoomNumber('');setBaseRent('');setAttached(false);setBalcony(false);}
          : detail ? () => setRoomId('') : undefined}
        action={showAddRoom ? undefined : detail ? 'Edit Room' : 'Add Room'}
        onAction={() => {
          if(detail){
            setRoomNumber(detail.roomNumber);
            setFloorNumber(String(detail.floorNumber));
            setSharingType(detail.sharingType);
            setBaseRent(String(detail.baseMonthlyRent));
            setAttached(detail.hasAttachedBathroom);
            setBalcony(detail.hasBalcony);
            setEditing(detail.id);
          }
          setShowAddRoom(true);
        }}
      />
    }>
      {!detail && !showAddRoom && selectedProperty && dashboardStats && <AppCard>
        <SummaryRow values={{Occupied:dashboardStats.occupiedBeds,Vacant:dashboardStats.vacantBeds,Maintenance:dashboardStats.maintenanceBeds}}/>
      </AppCard>}
      {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}
      {feedback ? (
        <AppCard highlighted>
          <Text style={TYPOGRAPHY.bodyMedium}>{feedback}</Text>
        </AppCard>
      ) : null}

      {!showAddRoom && !detail && <>
        <ManagementSearch label="Search by room number" value={searchQuery} setValue={setSearchQuery}
          onSearch={()=>applyFilter(selectedFloor,searchQuery)}/>
        <FilterChips branded options={floorOptions} selectedValue={selectedFloor} onSelect={value=>{
          setSelectedFloor(value);void applyFilter(value,searchQuery);
        }}/>
      </>}

      {showAddRoom ? (
        <AppCard style={styles.formCard}>
          <AppInput label="Room Number / Name *" value={roomNumber} onChangeText={setRoomNumber} testID="room-number-input" />
          <AppInput label="Floor *" value={floorNumber} onChangeText={setFloorNumber} keyboardType="number-pad" testID="room-floor-input" />
          <Text style={TYPOGRAPHY.label}>Room Type *</Text>
          <FilterChips branded options={SHARING_OPTIONS} selectedValue={sharingType} onSelect={setSharingType} />
          <Text style={TYPOGRAPHY.caption}>Add individual beds in Room Details to set capacity.</Text>
          <AppInput label="Monthly Rent (₹/bed) *" value={baseRent} onChangeText={setBaseRent} keyboardType="decimal-pad" testID="room-rent-input" />
          <View style={styles.roomHeader}>
            <Text style={TYPOGRAPHY.body}>Attached bathroom</Text>
            <Switch value={attached} onValueChange={setAttached} accessibilityLabel="Attached bathroom" />
          </View>
          <View style={styles.roomHeader}>
            <Text style={TYPOGRAPHY.body}>Balcony</Text>
            <Switch value={balcony} onValueChange={setBalcony} accessibilityLabel="Balcony" />
          </View>
        </AppCard>
      ) : null}

      {!showAddRoom && <>
      {!detail && <View style={styles.roomHeader}>
        <Text style={TYPOGRAPHY.body}>Has Vacant Beds</Text>
        <Switch accessibilityLabel="Has Vacant Beds" value={vacanciesOnly} onValueChange={setVacanciesOnly} />
      </View>}
      {!detail && vacanciesOnly && !rooms.some(r => r.vacantBeds > 0) && <Text style={TYPOGRAPHY.body}>No vacant beds in these rooms.</Text>}
      {rooms.length === 0 ? (
        <EmptyState
          iconName="bed-outline"
          title="No Rooms Found"
          message="Add rooms floor-wise and configure individual beds to track live occupancy."
          actionLabel="Add Room"
          onActionPress={() => setShowAddRoom(true)}
        />
      ) : (
        (detail ? [detail] : rooms.filter(room=>!vacanciesOnly || room.vacantBeds>0)).map((room) => (
          <AppCard key={room.id} style={styles.roomCard} onPress={detail ? undefined : ()=>setRoomId(room.id)}>
            <View style={styles.roomHeader}>
              <View style={{flex:1,minWidth:120}}>
                <Text style={TYPOGRAPHY.h2}>
                  Room {room.roomNumber} - {room.floorNumber === 0 ? 'Ground Floor' : `Floor ${room.floorNumber}`}
                </Text>
                <Text style={TYPOGRAPHY.caption}>
                  {room.sharingType.replace(/_/g, ' ')} · Base {formatINR(room.baseMonthlyRent)}/mo
                </Text>
              </View>
              <StatusBadge
                label={`${room.occupancyPercentage.toFixed(0)}% Full`}
                tone={room.vacantBeds === 0 && room.totalBeds > 0 ? 'navy' : 'success'}
              />
            </View>

            {!detail ? <View style={styles.roomHeader}>
              <Text style={TYPOGRAPHY.caption}>{room.vacantBeds} vacant · {room.maintenanceBeds} maintenance</Text>
              <View style={styles.viewDetailsRow}>
                <Text style={[TYPOGRAPHY.label,{color:PALETTE.brandDark}]}>View Details</Text>
                <Ionicons name="chevron-forward" size={14} color={PALETTE.brandDark} />
              </View>
            </View> : <>
            {(room.hasAttachedBathroom || room.hasBalcony) && <Text style={TYPOGRAPHY.caption}>
              {[room.hasAttachedBathroom && 'Attached bathroom',room.hasBalcony && 'Balcony'].filter(Boolean).join(' · ')}
            </Text>}
            <SummaryRow values={{Total:room.totalBeds,Occupied:room.occupiedBeds,Vacant:room.vacantBeds,Maintenance:room.maintenanceBeds}}/>
            <Text style={TYPOGRAPHY.h2}>Beds</Text>
            <View style={styles.bedsWrap}>
              {room.beds.map((bed) => {
                const stay = detailStays.find(b=>b.bedId===bed.id && ['ACTIVE','PENDING','NOTICE_GIVEN'].includes(b.status));
                const resident = residents.find(r=>r.userId===stay?.residentId);
                const free = bed.status==='VACANT';
                const service = bed.status==='MAINTENANCE';
                return <View key={bed.id} style={[
                  styles.bedBadge,
                  free && { borderColor: PALETTE.successBorder, backgroundColor: '#F0FDF4' },
                  service && { borderColor: PALETTE.warningBorder, backgroundColor: '#FFFBEB' },
                ]}>
                  <View style={styles.bedChipRow}>
                    <Text style={TYPOGRAPHY.h3}>{bed.bedCode}</Text>
                    <StatusBadge
                      label={bed.status.replace(/_/g, ' ')}
                      tone={free ? 'success' : service ? 'warning' : bed.status === 'RESERVED' ? 'brand' : 'navy'}
                    />
                  </View>
                  {resident && <Text style={TYPOGRAPHY.body}>{resident.fullName}</Text>}
                  {stay?.status==='NOTICE_GIVEN' && <Text style={TYPOGRAPHY.body}>
                    {stay.noticeApproved ? 'Occupied · Vacating '+formatDateShort(stay.expectedCheckOutDate) : 'Occupied · Notice pending review'}
                  </Text>}
                  {stay && <AppButton label={stay.status==='PENDING'?'Review Joining Payment':'View Stay'} variant="outline"
                    onPress={() => navigation.navigate('LeavingResidents',{bookingId:stay.id})} />}
                  {free && <AppButton label="Assign Bed" onPress={() => navigation.navigate('Residents',{bedId:bed.id})}/>}
                  {(free || service) && <View style={styles.bedChipRow}>
                    <AppButton label={service?'Mark Available':'Maintenance'} variant="outline" disabled={mutating}
                      onPress={() => toggleBedMaintenance(bed.id,bed.status)} />
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove bed ${bed.bedCode}`} disabled={mutating}
                      style={styles.removeBtn}
                      onPress={() => Alert.alert('Remove bed '+bed.bedCode+'?',
                      'This will remove it from the room.', [{text:'Cancel',style:'cancel'},
                        {text:'Remove',style:'destructive',onPress:()=>{void deleteBed(bed.id).catch(e=>setFeedback(e.message));}}])}>
                      <Ionicons name="trash-outline" size={16} color={PALETTE.error} />
                      <Text style={styles.removeText}>Remove</Text>
                    </Pressable>
                  </View>}
                </View>;
              })}
            </View>

            <View style={styles.addBedRow}>
              <View style={styles.bedInputWrap}>
                <AppInput
                  label="Add Bed Code"
                  value={newBedCodes[room.id] || ''}
                  onChangeText={(txt) =>
                    setNewBedCodes((prev) => ({ ...prev, [room.id]: txt }))
                  }
                  placeholder={`${room.roomNumber}-A`}
                />
              </View>
              <View style={styles.bedBtnWrap}>
                <AppButton
                  label="Add Bed"
                  onPress={() => handleAddBed(room.id)}
                  loading={mutating}
                />
              </View>
            </View>
            </>}
          </AppCard>
        ))
      )}

      {!detail && roomsMeta.hasNext ? (
        <AppButton
          label={`Load More Rooms (${rooms.length}/${roomsMeta.totalElements})`}
          variant="secondary"
          onPress={() =>
            fetchRooms({
              floorNumber: selectedFloor === 'ALL' ? undefined : Number(selectedFloor),
              search: searchQuery.trim() || undefined,
              page: roomsMeta.page + 1,
              append: true,
            })
          }
        />
      ) : null}
      </>}
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  formCard: {gap:16},
  roomCard: {gap:12},
  roomHeader: {flexDirection:'row',alignItems:'center',flexWrap:'wrap',justifyContent:'space-between',gap:8},
  bedsWrap: {gap:12},
  bedChipRow: {flexDirection:'row',alignItems:'center',flexWrap:'wrap',justifyContent:'space-between',gap:8},
  bedBadge: {
    padding: SPACING.md, gap:8, borderRadius: RADII.md, borderWidth: 1, borderColor:'#E5E7EB',
  },
  addBedRow: {
    flexDirection: 'row',
    alignItems: 'flex-end', flexWrap:'wrap',
    gap: SPACING.sm,
  },
  bedInputWrap: {
    flex: 1,minWidth:140,
  },
  viewDetailsRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  removeBtn: { minHeight: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: RADII.md, borderWidth: 1, borderColor: PALETTE.errorBorder, backgroundColor: PALETTE.errorSurface },
  removeText: { fontFamily: 'InterSemiBold', color: PALETTE.error },
  bedBtnWrap: {
    flexShrink: 0,
    minWidth: 110,
  },
});
