import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { TenantPaymentHistory } from './TenantPaymentHistory';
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
import { pgApi } from '../../api/pgApi';
import { paise, currency, joiningQuote } from './money';
import { usePortalData } from '../../context/PortalDataContext';
import { OwnerTabParamList } from '../../navigation/OwnerNavigator';
import { TYPOGRAPHY } from '../../theme/tokens';
import { BookingItem, ResidentItem } from '../../types/domain';
import { formatDateShort, formatINR, todayIsoDate } from '../../utils/displayFormatters';
import { isValidIndianMobile } from '../../utils/validation';

type SectionTab = 'DIRECTORY' | 'BOOKINGS' | 'INVITATIONS';

export const ResidentsScreen: React.FC = () => {
  const navigation = useNavigation<BottomTabNavigationProp<OwnerTabParamList>>();
  const {
    selectedProperty,
    residents,
    residentsMeta,
    invitations,
    invitationsMeta,
    bookings,
    bookingsMeta,
    ownerBeds, rooms, dashboardStats, invoices, invoicesMeta, fetchInvoices, rentLedger,
    loading,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
    fetchResidents,
    fetchInvitations,
    fetchBookings,
    onboardResident,
    verifyResidentKyc,
    generateInvitation,
    revokeInvitation,
    createBooking,
    updateBookingRent,
    rentRevisions,
    proposeRentRevision,
  } = usePortalData();

  const {params} = useRoute<RouteProp<OwnerTabParamList,'Residents'>>();
  const [tab, setTab] = useState<SectionTab>('DIRECTORY');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddResident, setShowAddResident] = useState(false);
  const [requestedBed,setRequestedBed] = useState('');
  const [historyId, setHistoryId] = useState('');
  const [detailsId, setDetailsId] = useState('');
  const detailStays = useDetailStays(selectedProperty?.id, bookings, !!detailsId);
  const [rejectionReason, setRejectionReason] = useState('');
  const [unassignedOnly, setUnassignedOnly] = useState(false);

  const [newPhone, setNewPhone] = useState('');
  const [newName, setNewName] = useState('');
  const [newOccupation, setNewOccupation] = useState('');
  const [newEmergencyName, setNewEmergencyName] = useState('');
  const [newEmergencyPhone, setNewEmergencyPhone] = useState('');

  const [allocResident, setAllocResident] = useState<ResidentItem | null>(null);
  const [selectedBedId, setSelectedBedId] = useState('');
  const [agreedRent, setAgreedRent] = useState('');
  const [securityDeposit, setSecurityDeposit] = useState('');
  const [refundable, setRefundable] = useState('');
  const [checkInDate, setCheckInDate] = useState(todayIsoDate());
  const [includeJoiningDay, setIncludeJoiningDay] = useState(true);
  const [inviteBed, setInviteBed] = useState('');
  const [sending, setSending] = useState(false);
  const quote = joiningQuote(checkInDate, paise(agreedRent), includeJoiningDay);

  const [rentEditBooking, setRentEditBooking] = useState<BookingItem | null>(null);
  const [editedRentAmount, setEditedRentAmount] = useState('');

  const [reviseBooking, setReviseBooking] = useState<BookingItem | null>(null);
  const [proposedRentAmount, setProposedRentAmount] = useState('');
  const [revisionEffectiveFrom, setRevisionEffectiveFrom] = useState(
    `${todayIsoDate().slice(0, 7)}-01`
  );
  const [revisionReason, setRevisionReason] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);

  const vacantBeds = useMemo(
    () => ownerBeds.filter((b) => b.status === 'VACANT'),
    [ownerBeds]
  );

  useEffect(() => {
    if (!params?.bedId && params?.action !== 'invite') return;
    setTab('DIRECTORY');
    setAllocResident(null);
    setDetailsId('');
    setReviseBooking(null);
    setShowAddResident(params.action === 'invite');
    setRequestedBed(params.bedId || '');
    setFeedback(params.bedId ? 'Select a verified tenant to assign this bed.' : null);
    navigation.setParams({action:undefined,bedId:undefined});
  }, [params,navigation]);
  const resolvedPropertyId = selectedProperty?.id;
  const selectedBed = vacantBeds.find(b=>b.id===selectedBedId);
  const selectedRoom = rooms.find(r=>r.id===selectedBed?.roomId);
  const detail = residents.find(r=>r.id===detailsId);
  const formOpen = !!(showAddResident || allocResident || reviseBooking || rentEditBooking);
  const list = !formOpen && !detail;
  const stayName = (booking: BookingItem) => {
    const room = rooms.find(r=>r.id===booking.roomId);
    const bed = ownerBeds.find(b=>b.id===booking.bedId);
    return [room && 'Room '+room.roomNumber, bed && 'Bed '+bed.bedCode].filter(Boolean).join(' · ');
  };
  const chooseBed = (id:string) => {
    setSelectedBedId(id);
    const room = rooms.find(r=>r.id===vacantBeds.find(b=>b.id===id)?.roomId);
    if (room) setAgreedRent(String(room.baseMonthlyRent));
  };

  useEffect(() => {
    if (allocResident && !selectedBedId && vacantBeds.length === 1) setSelectedBedId(vacantBeds[0].id);
  }, [allocResident, vacantBeds, selectedBedId]);

  const handleOpenRoomsBeds = () => navigation.navigate('RoomsBeds');

  const handleSearch = async () => {
    const q = searchQuery.trim() || undefined;
    if (tab === 'DIRECTORY') await fetchResidents({ search: q, page: 0, unassignedOnly });
    else if (tab === 'BOOKINGS') await fetchBookings({ search: q, page: 0 });
    else await fetchInvitations({ search: q, page: 0 });
  };

  const sendInvite = async (resident:ResidentItem, bedId?:string) => {
    if (!resolvedPropertyId) return setFeedback('Select a property before inviting a tenant.');
    const bed = vacantBeds.find(b => b.id === bedId);
    const invite = await generateInvitation(resident.id, {
      propertyId: resolvedPropertyId, roomId: bed?.roomId, bedId: bed?.id,
    });
    setFeedback('Invitation created for ' + resident.fullName + ' · WhatsApp ' + (invite.deliveryStatus ?? 'pending'));
  };

  const submitting = React.useRef(false);
  const submit = async (action:()=>Promise<void>) => {
    if (submitting.current) return;
    submitting.current = true;
    setSending(true);
    setFeedback(null);
    try { await action(); }
    catch (e) { setFeedback(e instanceof Error ? e.message : 'Unable to complete request. Please retry.'); }
    finally { submitting.current = false; setSending(false); }
  };

  const handleAddResident = async () => {
    const digits = newPhone.replace(/\D/g, '');
    if (!isValidIndianMobile(digits) || !newName.trim()) {
      setFeedback('Enter a valid 10-digit +91 mobile number and tenant full name.');
      return;
    }
    if (!resolvedPropertyId) return setFeedback('Select a property before inviting a tenant.');
    const known = residents.find(r => r.phone === '+91' + digits);
    if (known && known.fullName !== newName.trim()) {
      return setFeedback('This phone already belongs to another profile. Check the directory.');
    }
    const created = known ?? await onboardResident({
      phone: `+91${digits}`,
      fullName: newName.trim(),
      occupation: newOccupation.trim() || undefined,
      emergencyContactName: newEmergencyName.trim() || undefined,
      emergencyContactPhone: newEmergencyPhone.trim() || undefined,
    });
    await sendInvite(created, inviteBed);
    setInviteBed('');
    setNewPhone('');
    setNewName('');
    setNewOccupation('');
    setNewEmergencyName('');
    setNewEmergencyPhone('');
    setShowAddResident(false);
  };

  const handleCheckInAllocate = async () => {
    if (!allocResident) return;
    const bedId = selectedBed?.id;
    if (!bedId) {
      setFeedback('No vacant bed available. Add or vacate a bed first.');
      return;
    }
    const deposit = paise(securityDeposit);
    const refundableDepositPaise = paise(refundable || securityDeposit);
    if (!quote || !Number.isSafeInteger(deposit) || !Number.isSafeInteger(refundableDepositPaise) || refundableDepositPaise > deposit) {
      setFeedback('Check the joining date and financial terms. Refundable deposit cannot exceed the security deposit.');
      return;
    }
    await createBooking({
      residentId: allocResident.userId,
      bedId,
      checkInDate, agreedMonthlyRent: Number(agreedRent),
      securityDepositAmount: Number(securityDeposit), refundableDepositPaise,
      depositStatus: 'PENDING', includeJoiningDay, reserve: true,
    });
    setFeedback('Bed reserved. Verify the joining payment before activating this stay.');
    setRequestedBed('');
    setDetailsId('');
    setTab('BOOKINGS');
    setAllocResident(null);
  };

  const handleSaveBookingRent = async () => {
    if (!rentEditBooking) return;
    await updateBookingRent(rentEditBooking.id, {
      agreedMonthlyRent: Math.max(500, Number(editedRentAmount) || rentEditBooking.agreedMonthlyRent),
    });
    setFeedback('Updated monthly rent on active stay.');
    setRentEditBooking(null);
  };

  const handleProposeRevision = async () => {
    if (!reviseBooking) return;
    const amt = Number(proposedRentAmount);
    if (!Number.isFinite(amt) || amt < 500 || !revisionEffectiveFrom.trim() || !revisionReason.trim()) {
      setFeedback('Enter a valid proposed rent, effective date (YYYY-MM-DD), and reason.');
      return;
    }
    const created = await proposeRentRevision(reviseBooking.id, {
      proposedMonthlyRent: amt,
      effectiveDate: revisionEffectiveFrom.trim(),
      reason: revisionReason.trim(),
    });
    setFeedback(
      `Rent revision proposed (${formatINR(created.previousMonthlyRent)} to ${formatINR(created.proposedMonthlyRent)} effective ${formatDateShort(created.effectiveDate)}). Awaiting tenant acceptance.`
    );
    setReviseBooking(null);
    setRevisionReason('');
  };

  if (loading && residents.length === 0) {
    return <LoadingView fullscreen skeleton message="Loading tenants, stays and invitations..." />;
  }

  return (
    <AppScreen key={showAddResident ? 'invite' : allocResident ? 'assign' : reviseBooking ? 'revision' : detail?.id ?? tab} refreshing={refreshing} onRefresh={refreshAll}
      footer={allocResident && (
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppButton label="Reserve Bed" onPress={() => submit(handleCheckInAllocate)} loading={mutating || sending} disabled={!selectedBed} />
            </View>
            <View style={styles.half}>
              <AppButton label="Cancel" variant="secondary" onPress={() => setAllocResident(null)} />
            </View>
          </View>
      )}
      header={
      <ManagementHeader title={showAddResident ? 'Invite Tenant' : allocResident ? 'Financial Agreement'
        : detail ? 'Tenant Details' : reviseBooking ? 'Rent Revision' : requestedBed ? 'Assign Bed' : 'Tenants'}
        subtitle={selectedProperty?.name}
        back={() => {
          if (formOpen) {
            setShowAddResident(false);setAllocResident(null);setReviseBooking(null);setRentEditBooking(null);
          } else if (detail) {setDetailsId('');setHistoryId('');}
          else {setRequestedBed('');navigation.goBack();}
          setFeedback(null);
        }}
        action={list ? 'Invite' : undefined} onAction={()=>{setFeedback(null);setShowAddResident(true);}} />
    }>
      {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}

      {feedback ? (
        <AppCard highlighted>
          <Text style={TYPOGRAPHY.bodyMedium}>{feedback}</Text>
        </AppCard>
      ) : null}

      {list && <>
      {tab==='DIRECTORY' && dashboardStats && <AppCard>
        <SummaryRow values={{Total:residentsMeta.totalElements,Active:dashboardStats.activeBookings,'Pending KYC':dashboardStats.pendingKycCount}}/>
      </AppCard>}
      <ManagementSearch label="Search by name, phone or notes" value={searchQuery} setValue={setSearchQuery} onSearch={handleSearch}/>
      <FilterChips branded
        options={[
          { value: 'DIRECTORY', label: `Tenants (${residentsMeta.totalElements})` },
          { value: 'BOOKINGS', label: `Check-Ins (${bookingsMeta.totalElements})` },
          { value: 'INVITATIONS', label: `Invites (${invitationsMeta.totalElements})` },
        ]}
        selectedValue={tab}
        onSelect={setTab}
      />

      {tab === 'DIRECTORY' && selectedProperty ? (
        <FilterChips branded options={[
          { value: 'PROPERTY', label: 'Current property' },
          { value: 'UNASSIGNED', label: 'Unassigned tenants' },
        ]} selectedValue={unassignedOnly ? 'UNASSIGNED' : 'PROPERTY'}
          onSelect={(value) => {
            const unassigned = value === 'UNASSIGNED';
            setUnassignedOnly(unassigned);
            void fetchResidents({ page: 0, unassignedOnly: unassigned }).catch(() => undefined);
          }} />
      ) : null}
      </>}

      {showAddResident ? (
        <AppCard style={styles.formCard}>
          <Text style={TYPOGRAPHY.label}>Property Category</Text>
          <Text style={TYPOGRAPHY.body}>{selectedProperty?.propertyType?.replace(/_/g,' ') ?? 'Select a property'}</Text>
          <AppInput label="Tenant Full Name *" value={newName} onChangeText={setNewName} testID="resident-name-input" />
          <AppInput label="Mobile Number *" prefixText="+91" value={newPhone} onChangeText={(t) => setNewPhone(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={10} testID="resident-phone-input" />
          <AppInput label="Occupation" value={newOccupation} onChangeText={setNewOccupation} placeholder="Software Engineer" />
          <AppInput label="Emergency Contact Name" value={newEmergencyName} onChangeText={setNewEmergencyName} placeholder="Parent / Guardian" />
          <AppInput label="Emergency Contact Phone" value={newEmergencyPhone} onChangeText={setNewEmergencyPhone} placeholder="+919800000099" />
          <Text style={TYPOGRAPHY.label}>Bed preference · optional</Text>
          <FilterChips branded options={[{value:'',label:'Unassigned'}, ...vacantBeds.map(b=>({value:b.id,label:[rooms.find(r=>r.id===b.roomId)?.roomNumber,b.bedCode].filter(Boolean).join(' · ')}))]}
            selectedValue={inviteBed} onSelect={setInviteBed} />
          <Text style={TYPOGRAPHY.caption}>Confirm the assignment after KYC verification.</Text>
          <AppButton label="Send Invitation" iconName="send-outline" onPress={() => submit(handleAddResident)} loading={mutating || sending} testID="save-resident-button" />
        </AppCard>
      ) : null}

      {allocResident ? (
        <AppCard style={styles.formCard}>
          <Text style={TYPOGRAPHY.h2}>{allocResident.fullName}</Text>
          <Text style={TYPOGRAPHY.caption}>{selectedRoom ? 'Room '+selectedRoom.roomNumber+' · Floor '+selectedRoom.floorNumber : 'Select Available Bed'}</Text>
          {vacantBeds.length === 0 ? (
            <View style={styles.emptyBedsWrap}>
              <Text style={TYPOGRAPHY.body}>No VACANT beds found. Create a room and add a vacant bed first.</Text>
              <AppButton
                label="Add Rooms & Beds"
                variant="secondary"
                iconName="bed-outline"
                onPress={handleOpenRoomsBeds}
                testID="assign-bed-add-rooms-button"
              />
            </View>
          ) : (
            <FilterChips branded
              options={vacantBeds.map((b) => ({ value: b.id, label: b.bedCode }))}
              selectedValue={selectedBedId}
              onSelect={chooseBed}
            />
          )}
          <Text style={TYPOGRAPHY.h3}>Individual Financial Terms</Text>
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppInput testID="agreed-rent" label="Monthly Rent" value={agreedRent} onChangeText={setAgreedRent} keyboardType="decimal-pad" />
            </View>
            <View style={styles.half}>
              <AppInput testID="security-deposit" label="Security Deposit" value={securityDeposit} onChangeText={setSecurityDeposit} keyboardType="decimal-pad" />
            </View>
          </View>
          <AppInput label="Refundable (₹)" value={refundable} onChangeText={setRefundable} placeholder={securityDeposit || 'Full security deposit'} keyboardType="decimal-pad" />
          {selectedProperty && <Text style={TYPOGRAPHY.body}>Rent due on day {selectedProperty.defaultBillingDay} of each month</Text>}
          <AppInput label="Joining Date (YYYY-MM-DD)" value={checkInDate} onChangeText={setCheckInDate} />
          <FilterChips branded options={[{value:'exclude',label:'Exclude Joining Day'},{value:'include',label:'Include Joining Day'}]}
            selectedValue={includeJoiningDay ? 'include' : 'exclude'} onSelect={v => setIncludeJoiningDay(v==='include')} />
          {quote && Number.isSafeInteger(paise(securityDeposit)) && <View style={{gap:8,padding:16,borderRadius:16,backgroundColor:'#F5F4FF'}}>
            <Text style={TYPOGRAPHY.label}>Total Joining Payment</Text>
            <Text style={[TYPOGRAPHY.h1,{fontVariant:['tabular-nums'],color:'#463ED1'}]}>{currency(quote.amount + paise(securityDeposit))}</Text>
            <Text style={TYPOGRAPHY.body}>Chargeable Days · {quote.days} of {quote.monthDays}</Text>
            <Text style={TYPOGRAPHY.body}>Pro-Rated Joining Rent · {currency(quote.amount)}</Text>
            <Text style={TYPOGRAPHY.body}>Security Deposit · {currency(paise(securityDeposit))}</Text>
            <Text style={TYPOGRAPHY.caption}>The refundable portion is included in your security deposit. Reserving a bed does not activate this stay.</Text>
          </View>}
        </AppCard>
      ) : null}

      {rentEditBooking ? (
        <AppCard style={styles.formCard}>
          <Text style={TYPOGRAPHY.h2}>Configure Tenant Monthly Rent</Text>
          <AppInput label="New Monthly Rent" value={editedRentAmount} onChangeText={setEditedRentAmount} keyboardType="number-pad" />
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppButton label="Update Rent" onPress={handleSaveBookingRent} loading={mutating} />
            </View>
            <View style={styles.half}>
              <AppButton label="Cancel" variant="secondary" onPress={() => setRentEditBooking(null)} />
            </View>
          </View>
        </AppCard>
      ) : null}

      {reviseBooking ? (
        <AppCard style={styles.formCard}>
          <Text style={TYPOGRAPHY.h2}>Propose Fixed Rent Revision</Text>
          <Text style={TYPOGRAPHY.caption}>
            Current agreed rent {formatINR(reviseBooking.agreedMonthlyRent)} remains locked until accepted by the tenant.
          </Text>
          <AppInput
            label="Proposed Monthly Rent"
            value={proposedRentAmount}
            onChangeText={setProposedRentAmount}
            keyboardType="number-pad"
            testID="propose-revision-rent-input"
          />
          <AppInput
            label="Effective From (YYYY-MM-DD)"
            value={revisionEffectiveFrom}
            onChangeText={setRevisionEffectiveFrom}
            placeholder="2026-12-01"
            testID="propose-revision-date-input"
          />
          <AppInput
            label="Reason for Rent Revision"
            value={revisionReason}
            onChangeText={setRevisionReason}
            placeholder="Annual maintenance & amenity revision"
            testID="propose-revision-reason-input"
          />
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppButton
                label="Send Proposal"
                onPress={handleProposeRevision}
                loading={mutating}
                testID="submit-rent-revision-button"
              />
            </View>
            <View style={styles.half}>
              <AppButton label="Cancel" variant="secondary" onPress={() => setReviseBooking(null)} />
            </View>
          </View>
        </AppCard>
      ) : null}

      {!formOpen && <>
      {!detail && tab === 'DIRECTORY' && residents.length > 0 && vacantBeds.length === 0 && !allocResident ? (
        <AppCard style={styles.formCard}>
          <Text style={TYPOGRAPHY.h3}>No Vacant Beds Available</Text>
          <Text style={TYPOGRAPHY.body}>
            Add a room and at least one vacant bed before assigning a tenant.
          </Text>
          <AppButton
            label="Add Rooms & Beds"
            iconName="bed-outline"
            onPress={handleOpenRoomsBeds}
            testID="residents-add-rooms-beds-button"
          />
        </AppCard>
      ) : null}

      {tab === 'DIRECTORY' ? (
        residents.length === 0 ? (
          <EmptyState iconName="people-outline" title="No Tenants Yet" message="Onboard a tenant to assign beds or send secure invitations." />
        ) : (
          (detail ? [detail] : residents).map((res) => {
            const stays = detailStays.filter(b=>b.residentId===res.userId && b.status!=='CANCELLED');
            const current = stays.find(b=>b.status!=='CHECKED_OUT');
            return (
            <AppCard key={res.id} style={styles.itemCard}>
              <View style={styles.itemHeader}>
                <View style={{backgroundColor:'#EBEAFF',padding:12,borderRadius:32}}>
                  <Text style={[TYPOGRAPHY.label,{color:'#463ED1'}]}>{res.fullName.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()}</Text>
                </View>
                <View style={{flex:1,minWidth:100}}>
                  <Text style={TYPOGRAPHY.h3}>{res.fullName}</Text>
                  <Text style={TYPOGRAPHY.caption}>{current ? stayName(current) || current.status.replace(/_/g, ' ') : 'No assigned bed shown'}</Text>
                  <Text style={TYPOGRAPHY.caption}>{[res.phone, res.occupation].filter(Boolean).join(' · ')}</Text>
                </View>
                <StatusBadge label={res.kycVerified ? 'KYC VERIFIED' : 'KYC PENDING'} tone={res.kycVerified ? 'success' : 'warning'} />
              </View>
              <View style={styles.rowActions}>
                <AppButton label="Invite Tenant" disabled={!resolvedPropertyId || sending} variant="secondary" onPress={() => submit(() => sendInvite(res))} style={styles.flexBtn} />
                <AppButton
                  label="Assign Bed"
                  onPress={() => {
                    setAgreedRent('');
                    setSecurityDeposit('');
                    setRefundable('');
                    setAllocResident(res);
                    chooseBed(requestedBed || vacantBeds[0]?.id || '');
                  }}
                  disabled={!res.kycVerified || detailStays.some(b => b.residentId === res.userId && ['PENDING','ACTIVE','NOTICE_GIVEN'].includes(b.status))}
                  style={styles.flexBtn}
                />
                {!detail && <AppButton label="View Details" variant="outline" onPress={() => {
                  setDetailsId(detailsId === res.id ? '' : res.id);
                  setRejectionReason('');
                }} style={styles.flexBtn} />}
              </View>
              {detailsId === res.id && <>
                <Text style={TYPOGRAPHY.h3}>Stay & Room</Text>
                {current ? <>
                  <Text style={TYPOGRAPHY.body}>Joining date · {formatDateShort(current.checkInDate)}</Text>
                  <Text style={TYPOGRAPHY.body}>Monthly rent · {formatINR(current.agreedMonthlyRent)}</Text>
                  <Text style={TYPOGRAPHY.body}>Deposit · {formatINR(current.securityDepositAmount)} · {current.depositStatus}</Text>
                  <AppButton label="Financial Profile" onPress={()=>navigation.navigate('LeavingResidents',{bookingId:current.id})}/>
                </> : <Text style={TYPOGRAPHY.body}>No current stay in loaded records.</Text>}
                <Text style={TYPOGRAPHY.h3}>Contact Details</Text>
                <Text style={TYPOGRAPHY.body}>{res.email ?? 'Email unavailable'}</Text>
                <Text style={TYPOGRAPHY.body}>Emergency Contact · {res.emergencyContactPhone ?? '—'}</Text>
                <Text style={TYPOGRAPHY.h3}>Documents & KYC</Text>
                <Text style={TYPOGRAPHY.body}>{res.idProofType ?? 'No document submitted'} {res.idProofLast4 ? '•••• ' + res.idProofLast4 : ''}</Text>
                {res.kycStatus === 'PENDING' && res.idProofType && res.idProofLast4 ? <>
                  <AppButton label="Verify KYC" loading={mutating || sending} onPress={() => submit(async () => {
                    await verifyResidentKyc(res.id);
                    setFeedback('KYC verified for ' + res.fullName);
                  })} />
                  <AppInput label="Rejection reason" maxLength={250} value={rejectionReason} onChangeText={setRejectionReason} />
                  <AppButton label="Reject KYC" variant="outline" disabled={!rejectionReason.trim() || sending} onPress={() => submit(async () => {
                    await pgApi.rejectResidentKyc(res.id, rejectionReason.trim());
                    await handleSearch();
                    setFeedback('KYC rejected for ' + res.fullName);
                  })} />
                </> : <Text style={TYPOGRAPHY.label}>{res.kycStatus ?? (res.kycVerified ? 'Verified' : 'Awaiting submission')}</Text>}
                <Text style={TYPOGRAPHY.h3}>Payment Summary</Text>
                {invoices.filter(i=>i.residentId===res.userId && i.status!=='CANCELLED').map(i=>
                  <Text key={i.id} style={TYPOGRAPHY.body}>{i.invoiceNumber} · Due {formatINR(i.balanceDue)}</Text>)}
                {invoicesMeta?.hasNext && <AppButton label="Load More Invoices" variant="outline"
                  onPress={() => fetchInvoices({page: invoicesMeta.page + 1, append:true})}/>}
                {rentLedger.filter(entry=>entry.residentId===res.userId).map(entry=>
                  <Text key={entry.id} style={TYPOGRAPHY.caption}>{formatDateShort(entry.paymentDate)} · {formatINR(entry.amount)} · {entry.status}</Text>)}
                {resolvedPropertyId && <>
                  <AppButton label={historyId === res.id ? 'Hide Payment History' : 'Payment History'} variant="outline"
                    onPress={() => setHistoryId(historyId === res.id ? '' : res.id)} />
                  {historyId === res.id && <TenantPaymentHistory propertyId={resolvedPropertyId} residentId={res.userId} />}
                </>}
                <Text style={TYPOGRAPHY.h3}>Move-Out & Stay History</Text>
                {current?.expectedCheckOutDate && <Text style={TYPOGRAPHY.body}>{current.noticeApproved ? 'Approved' : 'Requested'} · {formatDateShort(current.expectedCheckOutDate)}</Text>}
                {stays.map(b =>
                  <AppButton key={b.id} label={'Stay · ' + formatDateShort(b.checkInDate) + ' · ' + b.status.replace(/_/g,' ')}
                    variant="outline" onPress={() => navigation.navigate('LeavingResidents',{bookingId:b.id})} />)}
              </>}
            </AppCard>
          );})
        )
      ) : tab === 'BOOKINGS' ? (
        bookings.length === 0 ? (
          <EmptyState iconName="bed-outline" title="No Bookings Yet" message="Assign a tenant to a vacant bed from the Tenants tab." />
        ) : (
          bookings.map((bk) => {
            const bookedTenant = residents.find((r) => r.userId === bk.residentId)?.fullName;
            const roomBed = stayName(bk);
            return (
            <AppCard key={bk.id} style={styles.itemCard}>
              <View style={styles.itemHeader}>
                <View style={{ flex: 1, minWidth: 110 }}>
                  <Text style={TYPOGRAPHY.h3}>{bookedTenant || `Stay #${bk.id.slice(0, 8)}`}</Text>
                  {roomBed ? <Text style={TYPOGRAPHY.caption}>{roomBed}</Text> : null}
                </View>
                <StatusBadge
                  label={bk.status.replace(/_/g, ' ')}
                  tone={
                    bk.status === 'ACTIVE'
                      ? 'success'
                      : bk.status === 'NOTICE_GIVEN'
                        ? 'warning'
                        : bk.status === 'PENDING'
                          ? 'brand'
                          : 'neutral'
                  }
                />
              </View>
              <Text style={TYPOGRAPHY.caption}>
                Check-In {formatDateShort(bk.checkInDate)} · {formatINR(bk.agreedMonthlyRent)}/mo · Deposit {formatINR(bk.securityDepositAmount)}
              </Text>
              <AppButton label={bk.status === 'PENDING' ? 'Review Joining Payment' : 'Move-Out & Settlement'}
                variant="outline" onPress={() => navigation.navigate('LeavingResidents', {bookingId: bk.id})} />
              {bk.status === 'ACTIVE' || bk.status === 'NOTICE_GIVEN' ? (
                <View style={styles.rowActions}>
                  <AppButton
                    label="Propose Revision"
                    variant="secondary"
                    onPress={() => {
                      setReviseBooking(bk);
                      setProposedRentAmount(String(bk.agreedMonthlyRent));
                    }}
                    testID={`propose-revision-${bk.id}`}
                    style={styles.flexBtn}
                  />
                </View>
              ) : null}
              {rentRevisions.filter((r) => r.bookingId === bk.id).length > 0 ? (
                <Text style={TYPOGRAPHY.caption}>
                  Latest Revision:{' '}
                  {rentRevisions.filter((r) => r.bookingId === bk.id)[0].status} (
                  {formatINR(
                    rentRevisions.filter((r) => r.bookingId === bk.id)[0].proposedMonthlyRent
                  )}
                  )
                </Text>
              ) : null}
            </AppCard>
            );
          })
        )
      ) : invitations.length === 0 ? (
        <EmptyState iconName="mail-open-outline" title="No Invitations Generated" message="Generate a secure single-use invitation from any tenant card." />
      ) : (
        invitations.map((inv) => (
          <AppCard key={inv.id} style={styles.itemCard}>
            <View style={styles.itemHeader}>
              <View style={{ flex: 1, minWidth: 110 }}>
                <Text style={TYPOGRAPHY.h3}>{inv.residentName || inv.phone}</Text>
                <Text style={TYPOGRAPHY.caption}>
                  {inv.phone} · Expires {formatDateShort(inv.expiresAt)}
                </Text>
              </View>
              <StatusBadge
                label={inv.status.replace(/_/g, ' ')}
                tone={
                  inv.status === 'ACCEPTED'
                    ? 'success'
                    : inv.status === 'PENDING'
                      ? 'warning'
                      : 'neutral'
                }
              />
            </View>
              <Text style={TYPOGRAPHY.caption}>
                WhatsApp · {(inv.deliveryStatus ?? 'Unknown').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
              </Text>
              {!['CANCELLED','REVOKED','ACCEPTED','EXPIRED'].includes(inv.status) ? <>
                <AppButton label="Resend" variant="outline" disabled={sending} onPress={() => submit(async () => {
                  const next = await pgApi.resendInvitation(inv.id);
                  setFeedback('Replacement invitation created · WhatsApp ' + (next.deliveryStatus ?? 'pending'));
                  await fetchInvitations({page:0});
                })} />
                <AppButton label="Revoke Invitation" variant="secondary" onPress={() => submit(async () => {await revokeInvitation(inv.id);})} />
              </> : null}
          </AppCard>
        ))
      )}

      {!detail && tab === 'DIRECTORY' && residentsMeta.hasNext ? (
        <AppButton
          label="Load More Tenants"
          variant="secondary"
          onPress={() => fetchResidents({ search: searchQuery.trim() || undefined, unassignedOnly, page: residentsMeta.page + 1, append: true })}
        />
      ) : null}
      {tab === 'BOOKINGS' && bookingsMeta.hasNext ? (
        <AppButton
          label="Load More Check-Ins"
          variant="secondary"
          onPress={() => fetchBookings({ search: searchQuery.trim() || undefined, page: bookingsMeta.page + 1, append: true })}
        />
      ) : null}
      {tab === 'INVITATIONS' && invitationsMeta.hasNext ? (
        <AppButton
          label="Load More Invitations"
          variant="secondary"
          onPress={() => fetchInvitations({ search: searchQuery.trim() || undefined, page: invitationsMeta.page + 1, append: true })}
        />
      ) : null}
      </>}
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  formCard: {gap:16},
  rowTwo: {flexDirection:'row',flexWrap:'wrap',gap:8},
  half: {flexGrow:1,flexBasis:132},
  itemCard: {gap:12},
  itemHeader: {flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'flex-start',gap:8},
  rowActions: {flexDirection:'row',flexWrap:'wrap',gap:8},
  flexBtn: {flexGrow:1,flexBasis:120},
  emptyBedsWrap: {gap:8},
});
