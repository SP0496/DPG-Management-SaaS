import React from 'react';
import { BottomTabBarProps, BottomTabNavigationProp, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import House from 'lucide-react-native/icons/house';
import BedDouble from 'lucide-react-native/icons/bed-double';
import Wallet from 'lucide-react-native/icons/wallet';
import UserRound from 'lucide-react-native/icons/user-round';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OwnerWorkspace } from './OwnerWorkspace';
import { pgApi } from '../api/pgApi';
import { NotificationsModal } from '../components/NotificationsModal';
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
  RoomsBeds: { propertyId?: string } | undefined;
  OwnerPayments: undefined;
  OwnerProfile: undefined;
  Properties: undefined;
  Residents: undefined;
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
              <Icon size={20} color={selected ? PALETTE.neutral : PALETTE.primary} />
            </View>
            <Text style={[styles.tabLabel, selected && styles.tabLabelSelected]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function OwnerNotifications() {
  const focused = useIsFocused();
  const navigation = useNavigation<BottomTabNavigationProp<OwnerTabParamList>>();
  const { notifications, markNotificationRead, markAllNotificationsRead, selectProperty } = usePortalData();
  return (
    <NotificationsModal visible={focused} notifications={notifications} onClose={navigation.goBack}
      onMarkRead={async (id) => { await markNotificationRead(id); }}
      onMarkAllRead={async () => { await markAllNotificationsRead(); }}
      onOpenNotificationTarget={async (item) => {
        if (!item.transactionSubmissionId) return;
        const submission = await pgApi.getPaymentSubmission(item.transactionSubmissionId).catch(() => null);
        if (submission?.propertyId) selectProperty(submission.propertyId);
        navigation.navigate('OwnerPayments');
      }} />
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
const ScopedReports = propertyScreen(ReportsScreen);

export const OwnerNavigator: React.FC = () => (
  <Tab.Navigator backBehavior="history" screenOptions={{ headerShown: false }}
    tabBar={(props) => <OwnerTabBar {...props} />}
    layout={({ children, navigation, state }) => (
      <OwnerWorkspace route={state.routes[state.index].name as keyof OwnerTabParamList}
        navigate={(name) => navigation.navigate(name)}>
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
    <Tab.Screen name="Reports" component={ScopedReports} />
    <Tab.Screen name="Notifications" component={OwnerNotifications} />
  </Tab.Navigator>
);

const styles = StyleSheet.create({
  tabBar: { flexDirection: 'row', backgroundColor: PALETTE.neutral, borderTopColor: PALETTE.secondary, borderTopWidth: 1, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 3, minHeight: 51, justifyContent: 'center', paddingVertical: 3 },
  tabIcon: { borderRadius: 11, minWidth: 47, padding: 4, alignItems: 'center' },
  tabIconSelected: { backgroundColor: PALETTE.primary },
  tabLabel: { fontSize: 11, color: PALETTE.muted, fontWeight: '600', textAlign: 'center' },
  tabLabelSelected: { color: PALETTE.primary, fontWeight: '800' },
});
