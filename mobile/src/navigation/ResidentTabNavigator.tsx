import React from 'react';
import { TouchableOpacity, Text, Image, View, useWindowDimensions } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DrawerActions, useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';

import { ResidentComplaintsScreen } from '../screens/resident/ResidentComplaintsScreen';
import { ResidentHomeScreen } from '../screens/resident/ResidentHomeScreen';
import { ResidentProfileScreen } from '../screens/resident/ResidentProfileScreen';
import { MyPaymentsScreen } from '../screens/resident/MyPaymentsScreen';
import { MyRoomScreen } from '../screens/resident/MyRoomScreen';
import Bell from 'lucide-react-native/icons/bell';
import House from 'lucide-react-native/icons/house';
import BedDouble from 'lucide-react-native/icons/bed-double';
import Wallet from 'lucide-react-native/icons/wallet';
import UserRound from 'lucide-react-native/icons/user-round';
import Wrench from 'lucide-react-native/icons/wrench';
import { usePortalData } from '../context/PortalDataContext';
import { colors, t, useTenantNav } from '../screens/resident/TenantUI';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function TenantHeaderActions({ dark }: { dark: boolean }) {
  const { unreadNotificationsCount, residentProfile } = usePortalData();
  const navigation = useTenantNav();
  return (
    <View style={[t.row, { marginRight: 12, gap: 4 }]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Notifications"
        onPress={() => navigation.navigate('Notifications')}
        style={{ padding: 12 }}
      >
        <Bell color={dark ? '#fff' : colors.ink} size={20} />
        {unreadNotificationsCount > 0 && (
          <Text
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              paddingHorizontal: 4,
              fontSize: 11,
              color: '#fff',
              borderRadius: 10,
              backgroundColor: colors.negative,
            }}
          >
            {unreadNotificationsCount}
          </Text>
        )}
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="My profile"
        hitSlop={6}
        onPress={() => navigation.navigate('ResidentTabs', { screen: 'ResidentProfile' })}
        style={{
          width: 36,
          height: 36,
          backgroundColor: dark ? '#fff' : colors.tint,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={t.link}>
          {residentProfile?.fullName
            .split(' ')
            .map((n) => n[0])
            .join('')
            .slice(0, 2)
            .toUpperCase()}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export type ResidentTabParamList = {
  ResidentHome: undefined;
  MyRoom: undefined;
  MyPayments: undefined;
  ResidentComplaints: undefined;
  ResidentProfile: undefined;
};

const Tab = createBottomTabNavigator<ResidentTabParamList>();

function FocusedStatusBar({ dark }: { dark: boolean }) {
  const focused = useIsFocused();
  if (!focused) return null;
  return (
    <StatusBar
      style={dark ? 'light' : 'dark'}
      backgroundColor={dark ? colors.primary : '#fff'}
    />
  );
}

export const ResidentTabNavigator: React.FC = () => {
  const { assignedRoom, residentDashboard } = usePortalData();
  const room = assignedRoom ?? residentDashboard?.assignedRoom;
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 350;
  const isDarkHeader = (routeName: string) =>
    routeName === 'ResidentHome' && !!room && !residentDashboard?.overdueInvoicesCount &&
    residentDashboard?.outstandingBalance !== 0;
  return (
    <Tab.Navigator
      screenLayout={({ route, children }) => (
        <>
          <FocusedStatusBar dark={isDarkHeader(route.name)} />
          {children}
        </>
      )}
      screenOptions={({ route, navigation }) => {
        const home = route.name === 'ResidentHome';
        const dark = isDarkHeader(route.name);
        const showProperty = !!room && !home && route.name !== 'MyRoom';
        const foreground = dark ? '#fff' : colors.ink;
        return {
          headerStyle: { backgroundColor: dark ? colors.primary : '#fff', height: Math.max(64, 42 * fontScale) + insets.top },
          headerTitleAlign: 'left',
          // Let headerTitle flex cleanly between headerLeft and a non-shrinking headerRight so long addresses always truncate without overlapping even if window metrics lag.
          headerTitleContainerStyle: {
            flex: 1,
            flexShrink: 1,
            minWidth: 0,
            maxWidth: '100%',
            overflow: 'hidden',
            marginEnd: 8,
          },
          headerRightContainerStyle: {
            flexGrow: 0,
            flexShrink: 0,
            flexBasis: 'auto',
          },
          headerTitle: () => (
            <View style={[t.row, { flex: 1, width: '100%', maxWidth: '100%', overflow: 'hidden', justifyContent: 'flex-start' }]}>
              {!room && home ? (
                <Image source={require('../../assets/tenant/wordmark.png')}
                  resizeMode="contain" style={{ width: compact ? 94 : 132, height: 36 }} />
              ) : (
                <>
                  {!compact && <Image source={require('../../assets/tenant/mark.png')}
                    style={{ width: 36, height: 36, borderRadius: 12, flexShrink: 0 }} />}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={[t.title, { color: foreground }]}>
                      {showProperty ? room.propertyName : 'GrihaSutra'}
                    </Text>
                    <Text numberOfLines={1} style={[t.small, dark && { color: foreground }]}>
                      {showProperty ? room.propertyAddress : 'Tenant'}
                    </Text>
                  </View>
                </>
              )}
            </View>
          ),
          headerRight: () => <TenantHeaderActions dark={dark} />,
          headerTintColor: foreground,
          headerTitleStyle: { fontWeight: '700' },

          // Resident drawer menu button
          headerLeft: () => (
            <TouchableOpacity
              onPress={() => {
                navigation.getParent()?.getParent()?.dispatch(DrawerActions.openDrawer());
              }}
              accessibilityRole="button"
              accessibilityLabel="Open navigation menu"
              activeOpacity={0.7}
              hitSlop={10}
              style={{ marginLeft: 8, padding: 9 }}
            >
              <Ionicons name="menu" size={24} color={foreground} />
            </TouchableOpacity>
          ),

          tabBarStyle: {
            backgroundColor: '#fff',
            borderTopColor: colors.line,
            height: 46 + 16 * fontScale + insets.bottom,
            paddingBottom: insets.bottom + 6,
            paddingTop: 6,
            paddingHorizontal: compact ? 0 : 8,
          },
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          tabBarActiveBackgroundColor: colors.tint,
          tabBarLabelStyle: { fontFamily: 'InterSemiBold', fontSize: 11, lineHeight: 16 },
          tabBarItemStyle: { borderRadius: 12, overflow: 'hidden' },
          tabBarIcon: ({ color }) => {
            const Icon = {
              ResidentHome: House,
              MyRoom: BedDouble,
              MyPayments: Wallet,
              ResidentComplaints: Wrench,
              ResidentProfile: UserRound,
            }[route.name];
            return <Icon color={color} size={20} />;
          },
        };
      }}
    >
      <Tab.Screen
        name="ResidentHome"
        component={ResidentHomeScreen}
        options={{ title: 'Resident Home', tabBarLabel: 'Home' }}
      />

      <Tab.Screen
        name="MyRoom"
        component={MyRoomScreen}
        options={{ title: 'My Room', tabBarLabel: compact ? 'Room' : 'My Room' }}
      />

      <Tab.Screen
        name="MyPayments"
        component={MyPaymentsScreen}
        options={{ title: 'My Rent & Payments', tabBarLabel: compact ? 'Rent' : 'Payments' }}
      />

      <Tab.Screen
        name="ResidentComplaints"
        component={ResidentComplaintsScreen}
        options={{
          title: 'Complaints',
          tabBarButton: () => null,
          tabBarItemStyle: { display: 'none' },
        }}
      />

      <Tab.Screen
        name="ResidentProfile"
        component={ResidentProfileScreen}
        options={{ title: 'Resident Profile', tabBarLabel: 'Profile' }}
      />
    </Tab.Navigator>
  );
};
