import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { ResidentComplaintsScreen } from '../screens/resident/ResidentComplaintsScreen';
import { ResidentHomeScreen } from '../screens/resident/ResidentHomeScreen';
import { ResidentProfileScreen } from '../screens/resident/ResidentProfileScreen';
import { MyPaymentsScreen } from '../screens/resident/MyPaymentsScreen';
import { MyRoomScreen } from '../screens/resident/MyRoomScreen';
import { COLORS } from '../theme/colors';

export type ResidentTabParamList = {
  ResidentHome: undefined;
  MyRoom: undefined;
  MyPayments: undefined;
  ResidentComplaints: undefined;
  ResidentProfile: undefined;
};

const Tab = createBottomTabNavigator<ResidentTabParamList>();

export const ResidentTabNavigator: React.FC = () => (
  <Tab.Navigator
    screenOptions={({ route }) => ({
      headerStyle: { backgroundColor: COLORS.midnightNavy },
      headerTintColor: COLORS.iceBlue,
      headerTitleStyle: { fontWeight: '700' },
      tabBarStyle: {
        backgroundColor: COLORS.midnightNavy,
        borderTopColor: COLORS.midnightNavyHover,
        height: 62,
        paddingBottom: 6,
        paddingTop: 6,
      },
      tabBarActiveTintColor: COLORS.iceBlue,
      tabBarInactiveTintColor: 'rgba(253, 253, 255, 0.68)',
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      tabBarIcon: ({ color, size }) => {
        const iconMap: Record<
          keyof ResidentTabParamList,
          keyof typeof Ionicons.glyphMap
        > = {
          ResidentHome: 'home-outline',
          MyRoom: 'bed-outline',
          MyPayments: 'wallet-outline',
          ResidentComplaints: 'construct-outline',
          ResidentProfile: 'person-circle-outline',
        };

        return (
          <Ionicons
            name={iconMap[route.name]}
            size={size}
            color={color}
          />
        );
      },
    })}
  >
    <Tab.Screen
      name="ResidentHome"
      component={ResidentHomeScreen}
      options={{ title: 'Resident Home', tabBarLabel: 'Home' }}
    />
    <Tab.Screen
      name="MyRoom"
      component={MyRoomScreen}
      options={{ title: 'My Room', tabBarLabel: 'My Room' }}
    />
    <Tab.Screen
      name="MyPayments"
      component={MyPaymentsScreen}
      options={{ title: 'My Rent & Payments', tabBarLabel: 'Payments' }}
    />
    <Tab.Screen
      name="ResidentComplaints"
      component={ResidentComplaintsScreen}
      options={{ title: 'Complaints', tabBarLabel: 'Complaints' }}
    />
    <Tab.Screen
      name="ResidentProfile"
      component={ResidentProfileScreen}
      options={{ title: 'Resident Profile', tabBarLabel: 'Profile' }}
    />
  </Tab.Navigator>
);
