// Mock ResidentNavigator for tests - use TabNavigator instead of DrawerNavigator
// to avoid gesture handler issues in test environment
// Use real GatewayCheckoutScreen to support testIDs like 'summary-resident-name'

import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ResidentTabNavigator } from '@/navigation/ResidentTabNavigator';
import { GatewayCheckoutScreen } from '@/screens/resident/GatewayCheckoutScreen';
import { PaymentHistoryScreen } from '@/screens/resident/PaymentHistoryScreen';
import { PaymentStatusScreen } from '@/screens/resident/PaymentStatusScreen';
import { FoodMenuScreen } from '@/screens/resident/FoodMenuScreen';
import { COLORS } from '@/theme/colors';
import { GatewayPaymentOrder } from '@/types/domain';

export type ResidentStackParamList = {
  ResidentTabs: undefined;
  GatewayCheckout: { invoiceId: string };
  PaymentStatus: { orderId: string; initialOrder?: GatewayPaymentOrder | null };
  PaymentHistory: undefined;
  Announcements: undefined;
  FoodMenu: undefined;
};

const Stack = createNativeStackNavigator<ResidentStackParamList>();

export const ResidentNavigator: React.FC = () => {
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
        component={() => React.createElement('View', { testID: 'announcements' }, 'Announcements')}
        options={{ title: 'Announcements' }}
      />
      <Stack.Screen
        name="FoodMenu"
        component={FoodMenuScreen}
        options={{ title: 'Food Menu' }}
      />
    </Stack.Navigator>
  );
};

export default ResidentNavigator;