import { Ionicons } from '@expo/vector-icons';
import { OwnerDetail, DetailRow, useSubmission } from './OwnerDetail';
import { formatINR } from '../../utils/displayFormatters';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { OwnerTabParamList } from '../../navigation/OwnerNavigator';
import Constants from 'expo-constants';
import { LogoutPrompt } from './confirmLogout';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { PALETTE } from '../../theme/colors';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { ErrorBanner } from '../../components/ErrorBanner';
import { SectionHeader } from '../../components/SectionHeader';
import { SecuritySettingsSection } from '../../components/SecuritySettingsSection';
import { DeleteAccountModal } from '../../components/DeleteAccountModal';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { usePortalData } from '../../context/PortalDataContext';
import { SPACING, TYPOGRAPHY } from '../../theme/tokens';

export const OwnerProfileScreen: React.FC = () => {
  const requestLogout = React.useContext(LogoutPrompt);
  const { user, updateAccountFullName, deleteAccount } = useAuth();
  const navigation = useNavigation<BottomTabNavigationProp<OwnerTabParamList,'OwnerProfile'>>();
  const route = useRoute<RouteProp<OwnerTabParamList,'OwnerProfile'>>();
  const [name,setName] = useState(user?.fullName ?? '');
  useEffect(()=>{
    if(route.params?.action==='settings'){
      setSettings(true);
      navigation.setParams({action:undefined});
    }
  },[route.params?.action,navigation]);
  const [repeatDays, setRepeatDays] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => { setPhotoFailed(false); }, [user?.profilePhotoUrl]);
  const {
    ownerProfile,
    ownerProperties, dashboardStats, selectedProperty,
    notificationPreferences,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
    updateOwnerBusinessProfile,
    updateNotificationPreferences,
  } = usePortalData();

  const [businessName, setBusinessName] = useState(ownerProfile?.businessName ?? '');
  const [panNumber, setPanNumber] = useState(ownerProfile?.panNumber ?? '');
  const [gstNumber, setGstNumber] = useState(ownerProfile?.gstNumber ?? '');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (ownerProfile) {
      setBusinessName(ownerProfile.businessName ?? '');
      setPanNumber(ownerProfile.panNumber ?? '');
      setGstNumber(ownerProfile.gstNumber ?? '');
    }
  }, [ownerProfile]);

  const {busy,submit} = useSubmission(setSavedNotice);
  const handleSave = async () => {
    setSavedNotice(null);
    if (!name.trim()) { setSavedNotice('Enter your full name.'); return; }
    if (!businessName.trim()) {
      setSavedNotice('PG Business Name is required.');
      return;
    }
    if(name.trim()!==user?.fullName) await updateAccountFullName(name.trim());
    if (businessName.trim() !== ownerProfile?.businessName || panNumber.trim() !== (ownerProfile?.panNumber ?? '') || gstNumber.trim() !== (ownerProfile?.gstNumber ?? '')) await updateOwnerBusinessProfile({
      businessName: businessName.trim(),
      panNumber: panNumber.trim() || undefined,
      gstNumber: gstNumber.trim() || undefined,
    });
    setSavedNotice('Account settings saved.');
  };

  return (
    <AppScreen refreshing={refreshing} onRefresh={refreshAll}>
      {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}
      {!settings && savedNotice ? (
        <AppCard highlighted>
          <Text style={[TYPOGRAPHY.bodyMedium,{flexShrink:1}]}>{savedNotice}</Text>
        </AppCard>
      ) : null}

      {!settings ? <>
        <AppCard style={{ alignItems: 'center', gap: 8 }}>
          <View style={styles.avatar}>
            {user?.profilePhotoUrl && !photoFailed ? (
              <Image source={{ uri: user.profilePhotoUrl }} style={styles.avatarPhoto} onError={() => setPhotoFailed(true)} />
            ) : (
              <Text style={[TYPOGRAPHY.h1, { color: PALETTE.brandDark }]}>{user?.fullName?.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase() || '?'}</Text>
            )}
          </View>
          <Text style={TYPOGRAPHY.h1}>{user?.fullName}</Text>
          <View style={{ alignSelf: 'center' }}>
            <StatusBadge label="Owner" tone="brand" />
          </View>
          <Text style={TYPOGRAPHY.body}>{user?.phone}</Text>
          {!!user?.email && <Text style={TYPOGRAPHY.body}>{user.email}</Text>}
          <View style={{ flexDirection:'row', flexWrap:'wrap', justifyContent:'space-around', width:'100%', borderTopColor:'#E5E7EB',borderTopWidth:1, paddingTop:16, marginTop:8,gap:12 }}>
            <View><Text style={TYPOGRAPHY.caption}>Properties</Text><Text style={TYPOGRAPHY.h3}>{ownerProperties.length} Managed</Text></View>
            <View><Text style={TYPOGRAPHY.caption}>Active Tenants</Text><Text style={TYPOGRAPHY.h3}>{dashboardStats?.activeBookings ?? '—'}</Text><Text style={TYPOGRAPHY.caption}>{selectedProperty?.name}</Text></View>
          </View>
        </AppCard>
        <SectionHeader title="Management" />
        <AppCard style={styles.card}>
          {([
            ['settings-outline','Account Settings','Profile, alerts & billing preferences',()=>setSettings(true)],
            ['business-outline','Properties',ownerProperties.length+' active PG & hostel properties',()=>navigation.navigate('Properties')],
            ['bar-chart-outline','Reports & Analytics','Occupancy & monthly rent trends',()=>navigation.navigate('Reports')],
          ] as const).map(([icon,title,caption,press],index)=>
            <Pressable key={title} accessibilityRole="button" onPress={press} style={[styles.rowBetween,{paddingVertical:12,gap:12,borderTopWidth:index?1:0,borderColor:'#E5E7EB'}]}>
              <View style={{padding:10,backgroundColor:'#F5F4FF',borderRadius:12}}><Ionicons name={icon} color="#635BFF" size={20}/></View>
              <View style={{flex:1,gap:4}}><Text style={TYPOGRAPHY.h3}>{title}</Text><Text style={TYPOGRAPHY.caption}>{caption}</Text></View>
              <Ionicons name="chevron-forward" color="#6B7280" size={18}/>
            </Pressable>)}
        </AppCard>
        <SectionHeader title="App Status" />
        <AppCard><Text style={TYPOGRAPHY.h3}>GrihaSutra Kendra</Text>
          <Text style={TYPOGRAPHY.caption}>Version {Constants.expoConfig?.version ?? Constants.nativeAppVersion ?? '—'}</Text>
        </AppCard>
        <Pressable accessibilityRole="button" onPress={requestLogout}
          style={{flexDirection:'row',gap:8,justifyContent:'center',alignItems:'center',minHeight:48,borderRadius:12,borderColor:'#FECACA',borderWidth:1,backgroundColor:'#FFFFFF'}}>
          <Ionicons name="log-out-outline" color="#DC2626" size={20}/><Text style={[TYPOGRAPHY.h3,{color:'#DC2626'}]}>Log Out</Text>
        </Pressable>
      </> : <OwnerDetail title="Account Settings" footer={<>
      <AppButton label="Save Changes" onPress={()=>submit(handleSave)} loading={busy||mutating} />
          </>} close={()=>{if(!busy){setSettings(false);setSavedNotice(null);setRepeatDays(null);}}}>
      {error && <ErrorBanner message={error} onDismiss={clearError}/>}
      <AppCard style={styles.card}>
        <Text style={TYPOGRAPHY.h2}>Profile Information</Text>
        <AppInput label="Full Name" value={name} onChangeText={setName} maxLength={120}/>
        <DetailRow label="Mobile Number" value={user?.phone} />
        <DetailRow label="Email Address" value={user?.email} />
      </AppCard>

      <AppCard style={styles.card}>
        <Text style={TYPOGRAPHY.h2}>Notification Alerts</Text>
        <Text style={TYPOGRAPHY.caption}>Alert switches save immediately.</Text>
        <View style={styles.rowBetween}>
          <Text style={[TYPOGRAPHY.bodyMedium,{flexShrink:1}]}>Rent Payment Alerts</Text>
          <Switch
            value={notificationPreferences?.paymentAlertsEnabled ?? true}
            onValueChange={val => submit(async()=>{
              await updateNotificationPreferences({ paymentAlertsEnabled: val });
              setSavedNotice('Payment alert preference updated.');
            })}
            disabled={mutating||busy}
            testID="pref-payment-alerts-switch"
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={[TYPOGRAPHY.bodyMedium,{flexShrink:1}]}>Overdue Rent Reminders</Text>
          <Switch
            value={notificationPreferences?.overdueRemindersEnabled ?? true}
            onValueChange={val => submit(async()=>{
              await updateNotificationPreferences({ overdueRemindersEnabled: val });
              setSavedNotice('Overdue reminder preference updated.');
            })}
            disabled={mutating||busy}
            testID="pref-overdue-reminders-switch"
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={[TYPOGRAPHY.bodyMedium,{flexShrink:1}]}>Due Date Reminders (Tenants)</Text>
          <Switch
            value={notificationPreferences?.dueRemindersEnabled ?? true}
            onValueChange={val => submit(async()=>{
              await updateNotificationPreferences({ dueRemindersEnabled: val });
              setSavedNotice('Due date reminder preference updated.');
            })}
            disabled={mutating||busy}
            testID="pref-due-reminders-switch"
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={[TYPOGRAPHY.bodyMedium,{flexShrink:1}]}>Collection Exceptions</Text>
          <Switch
            value={notificationPreferences?.ownerExceptionAlertsEnabled ?? true}
            onValueChange={val => submit(async()=>{
              await updateNotificationPreferences({ ownerExceptionAlertsEnabled: val });
              setSavedNotice('Owner exception alert preference updated.');
            })}
            disabled={mutating||busy}
            testID="pref-owner-exceptions-switch"
          />
        </View>
        {notificationPreferences?.overdueRepeatDays != null && <>
          <Text style={TYPOGRAPHY.bodyMedium}>Repeat overdue reminders every</Text>
          <AppInput label="Days (1–30)" keyboardType="number-pad" maxLength={2}
            value={repeatDays ?? String(notificationPreferences.overdueRepeatDays)} onChangeText={setRepeatDays} />
          {repeatDays !== null && <AppButton label="Save reminder interval" loading={mutating || busy}
            disabled={!/^(?:[1-9]|[12][0-9]|30)$/.test(repeatDays)}
            onPress={() => submit(async () => {
              await updateNotificationPreferences({overdueRepeatDays:Number(repeatDays)});
              setRepeatDays(null);
              setSavedNotice('Reminder interval saved.');
            })} />}
        </>}
        <DetailRow label="Complaint Updates" value="Not configurable"/>
        <DetailRow label="KYC Submissions" value="Not configurable"/>
      </AppCard>

      {selectedProperty && <AppCard style={styles.card}>
        <Text style={TYPOGRAPHY.h2}>Billing Preferences</Text>
        <Text style={TYPOGRAPHY.caption}>{selectedProperty.name}</Text>
        <DetailRow label="Default Rent Due Day" value={String(selectedProperty.defaultBillingDay)}/>
        <DetailRow label="Overdue Starts After" value={selectedProperty.gracePeriodDays+' days'}/>
        <DetailRow label="Late Fee" value={formatINR(selectedProperty.lateFeeAmount)}/>
        <AppButton variant="outline" label="Manage Property Billing" onPress={()=>{setSettings(false);navigation.navigate('Properties',{policyFor:selectedProperty.id});}}/>
      </AppCard>}
      <AppCard style={styles.card}>
        <Text style={TYPOGRAPHY.h2}>PG Business Registration</Text>
        <AppInput
          label="PG Business Name"
          value={businessName}
          onChangeText={setBusinessName}
          placeholder="Sunrise Executive PG"
          testID="owner-business-name-input"
        />
        <AppInput
          label="PAN Number"
          value={panNumber}
          onChangeText={setPanNumber}
          autoCapitalize="characters"
          placeholder="ABCDE1234F"
        />
        <AppInput
          label="GSTIN (Optional)"
          value={gstNumber}
          onChangeText={setGstNumber}
          autoCapitalize="characters"
          placeholder="29ABCDE1234F1Z5"
        />
      </AppCard>
      {savedNotice && <Text accessibilityRole="alert" style={TYPOGRAPHY.bodyMedium}>{savedNotice}</Text>}
      <SecuritySettingsSection />
      <AppCard style={[styles.card, styles.dangerCard]}>
        <Text style={[TYPOGRAPHY.h2, styles.dangerTitle]}>Danger Zone</Text>
        <Text style={TYPOGRAPHY.caption}>
          Permanently delete and anonymize your owner account. Active stays, unpaid invoices, or
          unsettled payments must be resolved first.
        </Text>
        <Pressable
          testID="owner-delete-account-button"
          accessibilityRole="button"
          accessibilityLabel="Delete Account"
          onPress={() => setDeleteModalOpen(true)}
          style={({ pressed }) => [styles.deleteButton, pressed && styles.deleteButtonPressed]}
        >
          <Ionicons name="trash-outline" size={18} color={PALETTE.error} />
          <Text style={styles.deleteButtonText}>Delete Account</Text>
        </Pressable>
      </AppCard>
      <DeleteAccountModal
        visible={deleteModalOpen}
        roleLabel="Owner"
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={async (reason) => {
          await deleteAccount(reason);
          setDeleteModalOpen(false);
        }}
      />
      </OwnerDetail>}
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  avatar: { width: 72, height: 72, backgroundColor: PALETTE.brandTint, borderRadius: 36, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarPhoto: { width: '100%', height: '100%' },
  card: { gap: SPACING.sm },
  rowBetween: { minHeight:48, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  dangerCard: { borderColor: PALETTE.errorBorder, backgroundColor: PALETTE.errorSurface },
  dangerTitle: { color: PALETTE.errorText },
  deleteButton: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.errorBorder,
    backgroundColor: PALETTE.neutral,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  deleteButtonPressed: { backgroundColor: PALETTE.errorTint },
  deleteButtonText: { fontSize: 15, fontFamily: 'InterBold', color: PALETTE.error },
});
