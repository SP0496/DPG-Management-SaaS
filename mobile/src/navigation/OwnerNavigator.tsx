import React from 'react';
import { BottomTabBarProps, BottomTabNavigationProp, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import House from 'lucide-react-native/icons/house';
import BedDouble from 'lucide-react-native/icons/bed-double';
import Wallet from 'lucide-react-native/icons/wallet';
import UserRound from 'lucide-react-native/icons/user-round';
import { FlatList, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LeavingResidentsScreen } from '../screens/owner/LeavingResidentsScreen';
import { OwnerWorkspace } from './OwnerWorkspace';
import { pgApi } from '../api/pgApi';
import { AppCard } from '../components/AppCard';
import { AppScreen } from '../components/AppScreen';
import { FilterChips } from '../components/FilterChips';
import { EmptyState } from '../components/EmptyState';
import { ErrorBanner } from '../components/ErrorBanner';
import { ManagementHeader } from '../screens/owner/ManagementControls';
import { useSubmission } from '../screens/owner/OwnerDetail';
import { Ionicons } from '@expo/vector-icons';
import { SPACING, TYPOGRAPHY } from '../theme/tokens';
import { formatDateShort } from '../utils/displayFormatters';
import type { NotificationItem } from '../types/domain';
import { usePortalData } from '../context/PortalDataContext';
import { OwnerComplaintsScreen } from '../screens/owner/OwnerComplaintsScreen';
import { OwnerDashboardScreen } from '../screens/owner/OwnerDashboardScreen';
import { OwnerPaymentsScreen } from '../screens/owner/OwnerPaymentsScreen';
import { OwnerProfileScreen } from '../screens/owner/OwnerProfileScreen';
import { PropertiesScreen } from '../screens/owner/PropertiesScreen';
import { RentManagementScreen } from '../screens/owner/RentManagementScreen';
import { ReportsScreen } from '../screens/owner/ReportsScreen';
import { ResidentsScreen } from '../screens/owner/ResidentsScreen';
import { RoomsBedsScreen } from '../screens/owner/RoomsBedsScreen';
import { PALETTE } from '../theme/colors';

export type OwnerStackParamList = {
  OwnerDashboard: undefined;
  RoomsBeds: { propertyId?: string; action?: 'add' | 'vacant' } | undefined;
  OwnerPayments: {action?: 'record'} | undefined;
  OwnerProfile: {action?: 'settings'} | undefined;
  Properties: { policyFor?: string } | undefined;
  Residents: {bedId?:string; action?:'invite'} | undefined;
  LeavingResidents: {bookingId?: string; page?:'ACTIVE' | 'NOTICE_GIVEN' | 'PENDING' | 'CHECKED_OUT'} | undefined;
  RentManagement: undefined;
  OwnerComplaints: undefined;
  Reports: undefined;
  Notifications: undefined;
};

export type OwnerTabParamList = OwnerStackParamList;

const Tab = createBottomTabNavigator<OwnerTabParamList>();
const primaryTabs = [
  { name: 'OwnerDashboard', label: 'Home', Icon: House },
  { name: 'RoomsBeds', label: 'Rooms', Icon: BedDouble },
  { name: 'OwnerPayments', label: 'Payments', Icon: Wallet },
  { name: 'OwnerProfile', label: 'Account', Icon: UserRound },
] as const;

function OwnerTabBar({ navigation, state }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = React.useState(false);
  React.useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (keyboardOpen) return null;
  const currentRoute = state.routes[state.index].name;
  const primaryRoute = currentRoute === 'RentManagement' ? 'OwnerPayments' : currentRoute;
  return (
    <View style={[styles.tabBar, { paddingBottom: Math.max(6, insets.bottom) }]}>
      {primaryTabs.map(({ name, label, Icon }) => {
        const selected = name === primaryRoute;
        const key = state.routes.find((route) => route.name === name)?.key;
        return (
          <Pressable key={name} testID={`owner-tab-${label.toLowerCase()}`}
            accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: key, canPreventDefault: true });
              if (!event.defaultPrevented && currentRoute !== name) navigation.navigate(name);
            }}
            style={styles.tab}>
            <View style={[styles.tabIcon, selected && styles.tabIconSelected]}>
              <Icon size={22} color={selected ? '#635BFF' : '#6B7280'} />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.25} style={[styles.tabLabel, selected && styles.tabLabelSelected]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function notificationDay(timestamp: string) {
  const now = new Date();
  const date = new Date(timestamp).toDateString();
  if (date === now.toDateString()) return 'Today';
  now.setDate(now.getDate() - 1);
  return date === now.toDateString() ? 'Yesterday' : formatDateShort(timestamp);
}

function OwnerNotifications() {
  const navigation = useNavigation<BottomTabNavigationProp<OwnerTabParamList>>();
  const { notifications, refreshing, markNotificationRead, markAllNotificationsRead, selectProperty, fetchNotifications } = usePortalData();
  const [filter,setFilter] = React.useState('ALL');
  const [failure,setFailure] = React.useState('');
  const { busy, submit } = useSubmission(setFailure);
  const unread = React.useMemo(() => notifications.filter(n => !n.read).length, [notifications]);
  const rows = React.useMemo(() => notifications.filter(n => filter === 'ALL' || (filter === 'READ') === n.read)
    .sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), [notifications, filter]);
  const open = async (item:NotificationItem) => {
    setFailure('');
    try {
      if (!item.read) await markNotificationRead(item.id);
      if (item.transactionSubmissionId) {
        const submission = await pgApi.getPaymentSubmission(item.transactionSubmissionId);
        if (submission.propertyId) selectProperty(submission.propertyId);
        navigation.navigate('OwnerPayments');
      } else if (item.type === 'PAYMENT') navigation.navigate('OwnerPayments');
      else if (item.type === 'INVOICE') navigation.navigate('RentManagement');
      else if (item.type === 'COMPLAINT') navigation.navigate('OwnerComplaints');
      else if (item.type === 'BOOKING') navigation.navigate('LeavingResidents', {bookingId:item.referenceId ?? undefined});
      else if (item.type === 'RENT_REVISION' || item.targetType === 'KYC') navigation.navigate('Residents');
      else if (item.type === 'ANNOUNCEMENT') navigation.navigate('Reports');
    } catch(e) {
      setFailure(e instanceof Error ? e.message : 'Unable to open this notification.');
    }
  };
  const reloadNotifications = () => { void fetchNotifications().catch(() => setFailure('Unable to load notifications.')); };
  return (
    <AppScreen
      scrollable={false}
      contentStyle={{padding: 0}}
      header={<ManagementHeader title="Notifications" subtitle={unread > 0 ? `${unread} unread` : 'All caught up'} back={navigation.goBack} action="Close" onAction={navigation.goBack} />}
    >
      <FlatList
        data={rows}
        keyExtractor={item => item.id}
        refreshing={refreshing}
        onRefresh={reloadNotifications}
        contentContainerStyle={{padding:SPACING.lg, paddingBottom:SPACING.xxl, gap:SPACING.md}}
        ListHeaderComponent={<View style={{gap:SPACING.md}}>
          {failure ? <ErrorBanner message={failure} onRetry={reloadNotifications} onDismiss={()=>setFailure('')} /> : null}
          {unread > 0 && <Pressable accessibilityRole="button" style={{alignSelf:'flex-end',minHeight:44,justifyContent:'center'}}
            disabled={busy} accessibilityState={{busy, disabled: busy}}
            onPress={() => submit(async () => { setFailure(''); await markAllNotificationsRead(); })}>
            <Text style={{fontFamily:'InterSemiBold',color:PALETTE.brand}}>Mark all read</Text>
          </Pressable>}
          <FilterChips branded options={[
            {value:'ALL',label:'All ('+notifications.length+')'},
            {value:'UNREAD',label:'Unread ('+unread+')'},
            {value:'READ',label:'Read ('+(notifications.length-unread)+')'}
          ]} selectedValue={filter} onSelect={setFilter} />
          {rows.length === 0 && (
            <EmptyState
              compact
              iconName="notifications-off-outline"
              title="No notifications"
              message={filter === 'UNREAD' ? 'You are all caught up on alerts.' : 'Updates about payments, notices, and complaints appear here.'}
            />
          )}
        </View>}
        renderItem={({item,index}) => <View style={{gap:SPACING.md}}>
          {(index === 0 || notificationDay(rows[index-1].createdAt) !== notificationDay(item.createdAt))
            && <Text style={TYPOGRAPHY.h3}>{notificationDay(item.createdAt)}</Text>}
          <AppCard onPress={() => submit(() => open(item))}
            style={{flexDirection:'row',gap:12,backgroundColor:item.read?PALETTE.neutral:PALETTE.brandSoft,borderColor:item.read?PALETTE.secondary:PALETTE.brandBorder}}>
            <Ionicons name={item.type==='PAYMENT' ? 'wallet-outline' : item.type==='COMPLAINT' ? 'build-outline' : 'notifications-outline'}
              color={item.read?PALETTE.secondaryText:PALETTE.brand} size={20} />
            <View style={{flex:1,gap:4}}>
              <Text style={TYPOGRAPHY.h3}>{item.title}</Text>
              <Text style={TYPOGRAPHY.body}>{item.body}</Text>
              <Text style={TYPOGRAPHY.caption}>{new Date(item.createdAt).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})}</Text>
            </View>
            {!item.read && <View accessibilityLabel="Unread" style={{width:8,height:8,borderRadius:4,backgroundColor:PALETTE.brand,marginTop:6}} />}
          </AppCard>
        </View>}
      />
    </AppScreen>
  );
}

// Remount property forms and local filters on a genuine property change.
function propertyScreen<P extends object>(Screen: React.ComponentType<P>) {
  return function ScopedScreen(props: P) {
    const { selectedProperty } = usePortalData();
    return <Screen key={selectedProperty?.id ?? 'no-property'} {...props} />;
  };
}

const ScopedOwnerDashboard = propertyScreen(OwnerDashboardScreen);
const ScopedRoomsBeds = propertyScreen(RoomsBedsScreen);
const ScopedOwnerPayments = propertyScreen(OwnerPaymentsScreen);
const ScopedResidents = propertyScreen(ResidentsScreen);
const ScopedRentManagement = propertyScreen(RentManagementScreen);
const ScopedOwnerComplaints = propertyScreen(OwnerComplaintsScreen);
const ScopedLeavingResidents = propertyScreen(LeavingResidentsScreen);
const ScopedReports = propertyScreen(ReportsScreen);

export const OwnerNavigator: React.FC = () => (
  <Tab.Navigator backBehavior="history" screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }}
    tabBar={(props) => <OwnerTabBar {...props} />}
    layout={({ children, navigation, state }) => (
      <OwnerWorkspace route={state.routes[state.index].name as keyof OwnerTabParamList}
        navigate={(name, settings) => settings ? navigation.navigate('OwnerProfile', {action:'settings'}) : navigation.navigate(name)}>
        {children}
      </OwnerWorkspace>
    )}>
    <Tab.Screen name="OwnerDashboard" component={ScopedOwnerDashboard} />
    <Tab.Screen name="RoomsBeds" component={ScopedRoomsBeds} />
    <Tab.Screen name="OwnerPayments" component={ScopedOwnerPayments} />
    <Tab.Screen name="OwnerProfile" component={OwnerProfileScreen} />
    <Tab.Screen name="Properties" component={PropertiesScreen} />
    <Tab.Screen name="Residents" component={ScopedResidents} />
    <Tab.Screen name="RentManagement" component={ScopedRentManagement} />
    <Tab.Screen name="OwnerComplaints" component={ScopedOwnerComplaints} />
    <Tab.Screen name="LeavingResidents" component={ScopedLeavingResidents} />
    <Tab.Screen name="Reports" component={ScopedReports} />
    <Tab.Screen name="Notifications" component={OwnerNotifications} />
  </Tab.Navigator>
);

const styles = StyleSheet.create({
  tabBar: { flexDirection: 'row', backgroundColor: PALETTE.neutral, borderTopColor: PALETTE.secondary, borderTopWidth: 1, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 3, minHeight: 51, justifyContent: 'center', paddingVertical: 3 },
  tabIcon: { borderRadius: 11, minWidth: 47, padding: 4, alignItems: 'center' },
  tabIconSelected: { backgroundColor: '#EBEAFF', borderRadius:22 },
  tabLabel: { textAlign: 'center', flexShrink: 1, fontSize: 12, color: '#6B7280', fontFamily: 'InterMedium' },
  tabLabelSelected: { color: '#635BFF', fontFamily: 'InterSemiBold' },
});
