import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PALETTE } from '../../theme/colors';
import { useNavigation, useFocusEffect, useRoute, type RouteProp } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSubmission } from './OwnerDetail';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { FilterChips } from '../../components/FilterChips';
import { LoadingView } from '../../components/LoadingView';
import { ManagementHeader, ManagementSearch, SummaryRow } from './ManagementControls';
import { pgApi } from '../../api/pgApi';
import { StatusBadge } from '../../components/StatusBadge';
import { usePortalData } from '../../context/PortalDataContext';
import { OwnerTabParamList } from '../../navigation/OwnerNavigator';
import { TYPOGRAPHY } from '../../theme/tokens';
import { RoomItem, PropertyItem, PropertyType } from '../../types/domain';
import { formatINR } from '../../utils/displayFormatters';

const PROPERTY_TYPES: { value: PropertyType; label: string }[] = [
  { value: 'MENS_PG', label: 'Mens PG' },
  { value: 'WOMENS_PG', label: 'Womens PG' },
  { value: 'CO_LIVING', label: 'Co-Living' },
  { value: 'HOSTEL', label: 'Hostel' },
];

export const PropertiesScreen: React.FC = () => {
  const navigation = useNavigation<BottomTabNavigationProp<OwnerTabParamList>>();
  const {
    selectedProperty,
    ownerProperties,
    properties,
    propertiesMeta,
    loading,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
    fetchProperties,
    selectProperty,
    createProperty,
    updateProperty,
    updatePropertyRentConfig,
    deactivateProperty,
  } = usePortalData();

  const [filter,setFilter] = useState('All');
  const [detailsId,setDetailsId] = useState('');
  const [inventory,setInventory] = useState<RoomItem[]>();
  const [failed,setFailed] = useState(false);
  const [retry,setRetry] = useState(0);
  useFocusEffect(React.useCallback(() => {
    let active = true;
    setFailed(false);
    setInventory(undefined);
    pgApi.listRooms().then(rows => {
      if (!active) return;
      if (Array.isArray(rows)) setInventory(rows);
      else setFailed(true);
    }).catch(()=>{if(active)setFailed(true);});
    return () => {active=false;};
  },[retry,refreshing,properties]));

  const [searchQuery, setSearchQuery] = useState('');
  const catalog = ownerProperties.length ? ownerProperties : properties;
  const detail = catalog.find(p => p.id === detailsId);
  const term = searchQuery.trim().toLowerCase();
  const shown = detail ? [detail] : (filter === 'All' ? properties : catalog.filter(p =>
    [p.name, p.city, p.state, p.addressLine1].some(value => value?.toLowerCase().includes(term)) &&
    (filter === 'Active' ? p.active : inventory?.some(r => r.propertyId === p.id && r.vacantBeds > 0))));
  const [showForm, setShowForm] = useState(false);
  const [step,setStep] = useState(1);
  const [editingProperty, setEditingProperty] = useState<PropertyItem | null>(null);
  const [rentConfigProperty, setRentConfigProperty] = useState<PropertyItem | null>(null);

  const [name, setName] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('CO_LIVING');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [billingDay, setBillingDay] = useState('5');
  const [graceDays, setGraceDays] = useState('3');
  const [lateFee, setLateFee] = useState('0');
  const [amenities, setAmenities] = useState('');

  const [cfgBillingDay, setCfgBillingDay] = useState('5');
  const [cfgGraceDays, setCfgGraceDays] = useState('3');
  const [noticePeriod, setNoticePeriod] = useState('0');
  const [deadlineDay, setDeadlineDay] = useState('7');
  const [cfgLateFee, setCfgLateFee] = useState('0');
  const [feedback, setFeedback] = useState<string | null>(null);

  const {busy, submit} = useSubmission(setFeedback);
  const {params} = useRoute<RouteProp<OwnerTabParamList,'Properties'>>();
  const openPolicy = React.useCallback((prop: PropertyItem) => {
    setFeedback(null);
    setRentConfigProperty(prop);
    setCfgBillingDay(String(prop.defaultBillingDay));
    setNoticePeriod(String(prop.noticePeriodDays ?? 0));
    setDeadlineDay(String(prop.noticeDeadlineDay ?? 7));
    setCfgGraceDays(String(prop.gracePeriodDays));
    setCfgLateFee(String(prop.lateFeeAmount));
  }, []);

  React.useEffect(() => {
    if (!params?.policyFor) return;
    if (params.policyFor === selectedProperty?.id) {
      setShowForm(false);
      setDetailsId('');
      openPolicy(selectedProperty);
    }
    navigation.setParams({policyFor: undefined});
  }, [params?.policyFor, selectedProperty, navigation, openPolicy]);

  const resetForm = () => {
    setEditingProperty(null);
    setStep(1);
    setName('');
    setPropertyType('CO_LIVING');
    setAddressLine1('');
    setCity('');
    setStateName('');
    setPostalCode('');
    setEmergencyContact('');
    setBillingDay('5');
    setGraceDays('3');
    setLateFee('0');
    setAmenities('');
  };

  const openEditForm = (item: PropertyItem) => {
    setStep(1);
    setEditingProperty(item);
    setName(item.name);
    setPropertyType(item.propertyType);
    setAddressLine1(item.addressLine1);
    setCity(item.city);
    setStateName(item.state);
    setPostalCode(item.postalCode);
    setEmergencyContact(item.emergencyContact);
    setBillingDay(String(item.defaultBillingDay));
    setGraceDays(String(item.gracePeriodDays));
    setLateFee(String(item.lateFeeAmount));
    setAmenities(item.amenities ?? '');
    setShowForm(true);
  };

  const validBilling = (day:string, grace:string, fee:string) => {
    if (!/^\d+$/.test(day) || Number(day)<1 || Number(day)>28 || !/^\d+$/.test(grace)
        || Number(grace)>30 || !/^\d+(\.\d{1,2})?$/.test(fee)) {
      setFeedback('Enter a due day from 1–28, a grace period from 0–30 days and a non-negative late fee.');
      return false;
    }
    return true;
  };

  const handleSaveProperty = async () => {
    if (!name.trim() || !addressLine1.trim() || !city.trim() || !emergencyContact.trim()) {
      setFeedback('Fill property name, address, city and emergency contact.');
      return;
    }
    if (!stateName.trim() || !/^[1-9]\d{5}$/.test(postalCode)) {
      setFeedback('Enter your state and valid six-digit PIN code.');
      return;
    }
    if (!validBilling(billingDay,graceDays,lateFee)) return;
    const payload = {
      name: name.trim(),
      propertyType,
      addressLine1: addressLine1.trim(),
      addressLine2: editingProperty?.addressLine2 ?? undefined,
      city: city.trim(),
      state: stateName.trim(),
      postalCode: postalCode.trim(),
      emergencyContact: emergencyContact.trim(),
      defaultBillingDay: Number(billingDay),
      gracePeriodDays: Number(graceDays),
      lateFeeAmount: Number(lateFee),
      amenities: amenities.trim() || undefined,
    };

    if (editingProperty) {
      await updateProperty(editingProperty.id, payload);
      setFeedback(`Updated property ${payload.name}.`);
    } else {
      await createProperty(payload);
      setFeedback(`Created property ${payload.name}.`);
    }
    resetForm();
    setShowForm(false);
  };

  const handleSaveRentConfig = async () => {
    if (!rentConfigProperty) return;
    if (!validBilling(cfgBillingDay,cfgGraceDays,cfgLateFee)) return;
    await updatePropertyRentConfig(rentConfigProperty.id, {
      defaultBillingDay: Number(cfgBillingDay),
      gracePeriodDays: Number(cfgGraceDays),
      lateFeeAmount: Number(cfgLateFee),
      noticePeriodDays: Number(noticePeriod),
      noticeDeadlineDay: Number(deadlineDay),
    });
    setFeedback(`Updated billing and notice rules for ${rentConfigProperty.name}.`);
    setRentConfigProperty(null);
  };

  const handleSearch = async () => {
    await fetchProperties({ search: searchQuery.trim() || undefined, page: 0 });
  };

  if (loading && properties.length === 0) {
    return <LoadingView fullscreen message="Loading your PG properties..." />;
  }

  return (
    <AppScreen key={showForm ? 'form' : rentConfigProperty?.id ? 'rules' : detail?.id ?? 'list'} refreshing={refreshing} onRefresh={refreshAll}
      footer={showForm && <>
          {step===4 && <AppButton
            label={editingProperty ? 'Save Property Changes' : 'Create Property'}
            onPress={() => submit(handleSaveProperty)}
            loading={mutating || busy}
            testID="save-property-button"
          />}
          {step<4 && <AppButton label="Next" testID="property-next" onPress={()=>{
            if (step===1 && !name.trim()) return setFeedback('Property name is required.');
            if (step===2 && (!addressLine1.trim() || !city.trim() || !stateName.trim() || !/^[1-9]\d{5}$/.test(postalCode)
              || !/^(?:\+91)?[6-9]\d{9}$/.test(emergencyContact.trim()))) return setFeedback('Enter a valid address, PIN code and manager phone number.');
            if (step===3 && !validBilling(billingDay,graceDays,lateFee)) return;
            setFeedback(null);
            setStep(step+1);
          }} />}
          {step>1 && <AppButton label="Previous" variant="outline" onPress={()=>setStep(step-1)} disabled={mutating || busy}/>}
      </>}
      header={
      <ManagementHeader
        title={showForm ? editingProperty ? 'Edit Property' : 'Add Property' : rentConfigProperty ? 'Billing & Notice Policy' : detail ? 'Property Details' : 'Properties'}
        back={() => {
          if (busy) return;
          if (showForm && step>1) setStep(step-1);
          else if (showForm) {resetForm();setShowForm(false);}
          else if (rentConfigProperty) setRentConfigProperty(null);
          else if (detail) setDetailsId('');
          else navigation.goBack();
        }}
        action={showForm || rentConfigProperty ? undefined : detail ? 'Edit' : 'Add Property'}
        onAction={() => {setFeedback(null);if(detail)openEditForm(detail);else setShowForm(true);}}
      />
    }>

      {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}
      {feedback ? (
        <AppCard highlighted>
          <Text style={TYPOGRAPHY.bodyMedium}>{feedback}</Text>
        </AppCard>
      ) : null}

      {!showForm && !rentConfigProperty && !detail && <>
        <ManagementSearch label="Search by property or city" value={searchQuery} setValue={setSearchQuery}
          testID="properties-search" onSearch={handleSearch}/>
        <FilterChips branded options={['All','Active','Has Vacancies'].map(value=>({value,label:value}))}
          selectedValue={filter} onSelect={setFilter}/>
      </>}
      {showForm ? (
        <AppCard style={styles.formCard}>
          <Text style={TYPOGRAPHY.caption}>Step {step} of 4</Text>
          <View style={{flexDirection:'row',gap:4}}>
            {[1,2,3,4].map(n=><View key={n} style={{height:4,borderRadius:4,flex:1,backgroundColor:n<=step?'#635BFF':'#E5E7EB'}}/>)}
          </View>
          {step===1 && <>
          <Text style={TYPOGRAPHY.h3}>Basic Information</Text>
          <FilterChips branded
            options={PROPERTY_TYPES}
            selectedValue={propertyType}
            onSelect={setPropertyType}
          />
          <AppInput label="Property Name" value={name} onChangeText={setName} placeholder="Sunrise Mens PG" testID="property-name-input" />
          </>}
          {step===2 && <>
          <Text style={TYPOGRAPHY.h3}>Address & Contact</Text>
          <AppInput label="Street Address"  value={addressLine1} onChangeText={setAddressLine1} placeholder="12th Main Road, BTM Layout" testID="property-address-input" />
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppInput label="City" value={city} onChangeText={setCity} placeholder="Bengaluru" testID="property-city-input" />
            </View>
            <View style={styles.half}>
              <AppInput testID="property-state" label="State" value={stateName} onChangeText={setStateName} placeholder="Karnataka" />
            </View>
          </View>
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppInput testID="property-pin" label="PIN Code" value={postalCode} onChangeText={setPostalCode} keyboardType="number-pad" />
            </View>
            <View style={styles.half}>
              <AppInput label="Manager Phone Number" value={emergencyContact} onChangeText={setEmergencyContact} placeholder="+919876543210" testID="property-contact-input" />
            </View>
          </View>
          </>}
          {step===3 && <>
          <Text style={TYPOGRAPHY.h3}>Amenities & Billing</Text>
          <View style={styles.rowThree}>
            <View style={styles.third}>
              <AppInput label="Billing Day" value={billingDay} onChangeText={setBillingDay} keyboardType="number-pad" />
            </View>
            <View style={styles.third}>
              <AppInput label="Grace Days" value={graceDays} onChangeText={setGraceDays} keyboardType="number-pad" />
            </View>
            <View style={styles.third}>
              <AppInput label="Late Fee" value={lateFee} onChangeText={setLateFee} keyboardType="number-pad" />
            </View>
          </View>
          <AppInput label="Amenities" value={amenities} onChangeText={setAmenities} placeholder="WiFi, Laundry, Meals" />
          </>}
          {step===4 && <>
          <Text style={TYPOGRAPHY.h3}>Review Property</Text>
          <Text style={TYPOGRAPHY.body}>{name} · {propertyType.replace(/_/g,' ')}</Text>
          <Text style={TYPOGRAPHY.body}>{addressLine1}, {city}, {stateName} {postalCode}</Text>
          <Text style={TYPOGRAPHY.body}>{emergencyContact}</Text>
          {!!amenities.trim() && <Text style={TYPOGRAPHY.body}>{amenities.trim()}</Text>}
          <Text style={TYPOGRAPHY.body}>Due day {billingDay} · Grace {graceDays} days · Late fee {formatINR(Number(lateFee))}</Text>
          </>}
        </AppCard>
      ) : null}

      {!showForm && <>
      {rentConfigProperty ? (
        <AppCard style={styles.formCard}>
          <Text style={TYPOGRAPHY.h2}>Rent & Due Date Settings: {rentConfigProperty.name}</Text>
          <View style={styles.rowThree}>
            <View style={styles.third}>
              <AppInput label="Due Day (1-28)" value={cfgBillingDay} onChangeText={setCfgBillingDay} keyboardType="number-pad" />
            </View>
            <View style={styles.third}>
              <AppInput label="Grace Days" value={cfgGraceDays} onChangeText={setCfgGraceDays} keyboardType="number-pad" />
            </View>
            <View style={styles.third}>
              <AppInput label="Late Fee" value={cfgLateFee} onChangeText={setCfgLateFee} keyboardType="number-pad" />
            </View>
          </View>
          <Text style={TYPOGRAPHY.h2}>Move-Out Notice Policy</Text>
          <Text style={TYPOGRAPHY.label}>Required Notice Period</Text>
          <FilterChips branded selectedValue={noticePeriod} onSelect={setNoticePeriod}
            options={[{value:'0',label:'One calendar month'}, {value:'15',label:'15 days'}, {value:'45',label:'45 days'}]} />
          <Text style={TYPOGRAPHY.label}>Monthly Submission Deadline</Text>
          <FilterChips branded selectedValue={deadlineDay} onSelect={setDeadlineDay}
            options={['5','7','10'].map(value => ({value, label:value+'th'}))} />
          <Text style={TYPOGRAPHY.h3}>Live Policy Preview</Text>
          <Text style={TYPOGRAPHY.caption}>
            Submit by the {deadlineDay}th of the preceding month and at least {noticePeriod === '0' ? 'one calendar month' : noticePeriod + ' days'} in advance. Late notices remain open for owner review.
          </Text>
          <View style={styles.rowTwo}>
            <View style={styles.half}>
              <AppButton label="Save Rent Rules" onPress={() => submit(handleSaveRentConfig)} loading={mutating || busy} />
            </View>
            <View style={styles.half}>
              <AppButton label="Cancel" variant="outline" disabled={busy} onPress={() => setRentConfigProperty(null)} />
            </View>
          </View>
        </AppCard>
      ) : null}

      {!rentConfigProperty && <>
      {failed && <ErrorBanner message="Room statistics unavailable." onRetry={()=>setRetry(n=>n+1)}/>}
      {!detail && filter === 'Has Vacancies' && !inventory && !failed && <LoadingView message="Loading availability…" />}
      {!shown.length && (filter !== 'Has Vacancies' || inventory) && <EmptyState iconName="business-outline"
        title={searchQuery || filter!=='All' ? 'No matching properties' : 'No properties added yet'}
        message={searchQuery || filter!=='All' ? 'Try another search or filter.' : 'Add your first PG or hostel to manage rooms, beds and rent.'}
        actionLabel={searchQuery || filter !== 'All' ? undefined : 'Add Property'}
        onActionPress={searchQuery || filter !== 'All' ? undefined : () => { setFeedback(null); setShowForm(true); }} />}
      {shown.map(prop=>{
        const rooms = inventory?.filter(r => r.propertyId===prop.id);
        const occupied = rooms?.reduce((n,r)=>n+r.occupiedBeds,0) ?? 0;
        const total = rooms?.reduce((n,r)=>n+r.totalBeds,0) ?? 0;
        const vacant = rooms?.reduce((n,r)=>n+r.vacantBeds,0) ?? 0;
        const percent = total ? Math.round(100*occupied/total) : 0;
        const selected = selectedProperty?.id===prop.id;
        const address = [prop.addressLine1,prop.addressLine2,prop.city,prop.state,prop.postalCode].filter(Boolean).join(', ');
        const manageRooms = () => {selectProperty(prop.id);navigation.navigate('RoomsBeds');};
        return <AppCard key={prop.id} style={[styles.propCard,selected && {borderColor:'#635BFF'}]}>
          <View style={styles.cardHeader}>
            <View style={styles.propTitleWrap}>
              <Text style={TYPOGRAPHY.h2}>{prop.name}</Text>
              <Text style={TYPOGRAPHY.caption}>{detail ? prop.propertyType.replace(/_/g,' ') : address}</Text>
            </View>
            <StatusBadge label={prop.active ? 'Active' : 'Inactive'} tone={prop.active ? 'success' : 'neutral'}/>
          </View>
          {rooms && <>
            <SummaryRow values={{Rooms:rooms.length,Beds:total,Occupied:occupied,Vacant:vacant}}/>
            <View style={styles.cardHeader}><Text style={TYPOGRAPHY.label}>Occupancy</Text><Text style={TYPOGRAPHY.label}>{percent}%</Text></View>
            <View style={{backgroundColor:'#EBEAFF',height:8,borderRadius:4,overflow:'hidden'}}>
              <View style={{backgroundColor:'#635BFF',height:8,width:(percent+'%') as `${number}%`}}/>
            </View>
          </>}
          {!detail ? <>
            <View style={styles.rowTwo}>
              {selected ? (
                <View style={[styles.half, { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48 }]}>
                  <Ionicons name="checkmark-circle" size={18} color={PALETTE.brandDark} />
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: PALETTE.brandDark, flexShrink: 1 }]}>Active Property</Text>
                </View>
              ) : prop.active && <AppButton label="Switch to Property" style={styles.half} onPress={()=>selectProperty(prop.id)}/>}
              <AppButton label="View Details" variant="outline" style={styles.half} onPress={()=>setDetailsId(prop.id)}/>
            </View>
            <AppButton label="Rooms & Beds" variant="outline" iconName="bed-outline" disabled={!prop.active}
              onPress={manageRooms} testID={'property-rooms-beds-'+prop.id}/>
          </> : <>
            <Text style={TYPOGRAPHY.h3}>Address & Contact</Text>
            <Text selectable style={TYPOGRAPHY.body}>{address}</Text>
            <Text selectable style={TYPOGRAPHY.body}>Manager · {prop.emergencyContact}</Text>
            <Text style={TYPOGRAPHY.h3}>Room & Bed Summary</Text>
            {rooms?.map(r=><Text key={r.id} style={TYPOGRAPHY.body}>Room {r.roomNumber} · {r.occupiedBeds} / {r.totalBeds} occupied</Text>)}
            <AppButton label="Manage Rooms" onPress={manageRooms} disabled={!prop.active}/>
            <Text style={TYPOGRAPHY.h3}>Amenities</Text>
            <Text style={TYPOGRAPHY.body}>{prop.amenities || 'No amenities listed'}</Text>
            <Text style={TYPOGRAPHY.h3}>Property Preferences</Text>
            <Text style={TYPOGRAPHY.body}>Rent due on day {prop.defaultBillingDay} · {prop.gracePeriodDays} grace days</Text>
            <Text style={TYPOGRAPHY.body}>Late fee · {formatINR(prop.lateFeeAmount)}</Text>
            <View style={styles.rowTwo}>
              <AppButton
                label="Billing & Notice Policy"
                variant="secondary"
                onPress={() => {
                  openPolicy(prop);
                }}
                style={styles.half}
              />
              <AppButton
                label="Deactivate"
                variant="outline"
                onPress={() => Alert.alert('Deactivate property?',prop.name,[{text:'Cancel',style:'cancel'},
                    {text:'Deactivate',style:'destructive',onPress:()=>{void deactivateProperty(prop.id).catch(()=>setFeedback('Unable to deactivate property.'));}}])}
                style={styles.half}
              />
            </View>
          </>}
        </AppCard>;
      })}
      {!detail && filter === 'All' && propertiesMeta.hasNext ? (
        <AppButton
          label={`Load More Properties (${properties.length}/${propertiesMeta.totalElements})`}
          variant="secondary"
          onPress={() =>
            fetchProperties({
              search: searchQuery.trim() || undefined,
              page: propertiesMeta.page + 1,
              append: true,
            })
          }
        />
      ) : null}
      </>}
      </>}
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  formCard: {gap:16},
  propCard: {gap:12},
  cardHeader: {flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8,alignItems:'center'},
  propTitleWrap: {flex:1,minWidth:120,gap:4},
  rowTwo: {flexDirection:'row',gap:8,flexWrap:'wrap'},
  half: {flexBasis:132,flexGrow:1},
  rowThree: {flexDirection:'row',gap:8,flexWrap:'wrap'},
  third: {flexBasis:100,flexGrow:1},
});
