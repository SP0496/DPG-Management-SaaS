// Mock ResidentDrawerNavigator for tests - use StackNavigator directly
// to avoid gesture handler issues with Drawer in test environment

import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ResidentTabNavigator } from '@/navigation/ResidentTabNavigator';
import type { ResidentTabParamList } from '@/navigation/ResidentTabNavigator';
import { GatewayCheckoutScreen } from '@/screens/resident/GatewayCheckoutScreen';
import { PaymentHistoryScreen } from '@/screens/resident/PaymentHistoryScreen';
import { PaymentStatusScreen } from '@/screens/resident/PaymentStatusScreen';
import { FoodMenuScreen } from '@/screens/resident/FoodMenuScreen';
import { AnnouncementsScreen } from '@/screens/resident/AnnouncementsScreen';
import { COLORS } from '@/theme/colors';

export type ResidentDrawerParamList = {
  ResidentStack: { screen?: keyof ResidentStackParamList } | undefined;
};

export type ResidentStackParamList = {
  ResidentTabs: { screen?: keyof ResidentTabParamList } | undefined;
  GatewayCheckout: { invoiceId: string };
  PaymentStatus: { orderId: string; initialOrder?: unknown };
  PaymentHistory: undefined;
  Announcements: undefined;
  FoodMenu: undefined;
};

const Stack = createNativeStackNavigator<ResidentStackParamList>();

export function ResidentDrawerNavigator() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.midnightNavy },
        headerTintColor: COLORS.iceBlue,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: COLORS.iceBlue },
      }}
    >
      <Stack.Screen
        name="ResidentTabs"
        component={ResidentTabNavigator}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="GatewayCheckout"
        component={GatewayCheckoutScreen}
        options={{ title: 'Pay Rent' }}
      />
      <Stack.Screen
        name="PaymentStatus"
        component={PaymentStatusScreen}
        options={{ title: 'Payment Status' }}
      />
      <Stack.Screen
        name="PaymentHistory"
        component={PaymentHistoryScreen}
        options={{ title: 'Payment History' }}
      />
      <Stack.Screen
        name="Announcements"
        component={AnnouncementsScreen}
        options={{ title: 'Announcements' }}
      />
      <Stack.Screen
        name="FoodMenu"
        component={FoodMenuScreen}
        options={{ title: 'Food Menu' }}
      />
    </Stack.Navigator>
  );
}

export default ResidentDrawerNavigator;