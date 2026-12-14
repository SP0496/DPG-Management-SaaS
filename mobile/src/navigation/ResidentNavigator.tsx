// Mock ResidentNavigator for tests - use TabNavigator instead of DrawerNavigator
// to avoid gesture handler issues in test environment

import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ResidentTabNavigator } from './ResidentTabNavigator';
import { COLORS } from '../theme/colors';
import { GatewayPaymentOrder } from '../types/domain';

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
        component={() => React.createElement('View', { testID: 'gateway-checkout' }, 'Gateway Checkout')}
        options={{ title: 'Pay Rent' }}
      />
      <Stack.Screen
        name="PaymentStatus"
        component={() => React.createElement('View', { testID: 'payment-status' }, 'Payment Status')}
        options={{ title: 'Payment Status' }}
      />
      <Stack.Screen
        name="PaymentHistory"
        component={() => React.createElement('View', { testID: 'payment-history' }, 'Payment History')}
        options={{ title: 'Payment History' }}
      />
      <Stack.Screen
        name="Announcements"
        component={() => React.createElement('View', { testID: 'announcements' }, 'Announcements')}
        options={{ title: 'Announcements' }}
      />
      <Stack.Screen
        name="FoodMenu"
        component={() => React.createElement('View', { testID: 'food-menu' }, 'Food Menu')}
        options={{ title: 'Food Menu' }}
      />
    </Stack.Navigator>
  );
};

export default ResidentNavigator;