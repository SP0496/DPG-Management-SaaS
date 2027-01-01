import { useFonts } from 'expo-font';
import React from 'react';
import { useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { ResidentTabNavigator, ResidentTabParamList } from './ResidentTabNavigator';
import { PaymentHistoryScreen } from '../screens/resident/PaymentHistoryScreen';
import { FoodMenuScreen } from '../screens/resident/FoodMenuScreen';
import { AnnouncementsScreen } from '../screens/resident/AnnouncementsScreen';
import { NotificationsScreen, SettingsScreen } from '../screens/resident/ResidentProfileScreen';
import { StayScreen } from '../screens/resident/StayScreen';
import { colors } from '../screens/resident/TenantUI';

export type ResidentStackParamList = {
  ResidentTabs: { screen: keyof ResidentTabParamList } | undefined;
  PaymentHistory: undefined;
  Announcements: undefined;
  FoodMenu: undefined;
  Notifications: undefined;
  Settings: undefined;
  Stay: { bookingId: string; view: 'Notice' | 'Deposit' | 'Settlement' | 'Agreement' | 'History' };
};
const Stack = createNativeStackNavigator<ResidentStackParamList>();
function FocusedLightHeaderStatusBar() {
  const focused = useIsFocused();
  if (!focused) return null;
  return <StatusBar style="dark" backgroundColor="#fff" />;
}

export function ResidentNavigator() {
  useFonts({
    TenantMono: require('@expo-google-fonts/source-code-pro/500Medium/SourceCodePro_500Medium.ttf'),
  });
  return (
    <Stack.Navigator
      screenLayout={({ route, children }) =>
        route.name === 'ResidentTabs' ? (
          children
        ) : (
          <>
            <FocusedLightHeaderStatusBar />
            {children}
          </>
        )
      }
      screenOptions={{
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: colors.ink,
        headerTitleAlign: 'center',
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: 'InterSemiBold', fontSize: 16 },
        contentStyle: { backgroundColor: colors.surface },
      }}
    >
      <Stack.Screen
        name="ResidentTabs"
        component={ResidentTabNavigator}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="PaymentHistory"
        component={PaymentHistoryScreen}
        options={{ title: 'Monthly Payment History' }}
      />
      <Stack.Screen name="Announcements" component={AnnouncementsScreen} />
      <Stack.Screen name="FoodMenu" component={FoodMenuScreen} options={{ title: 'Food Menu' }} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
      <Stack.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: 'Account Settings' }}
      />
      <Stack.Screen
        name="Stay"
        component={StayScreen}
        options={({ route }) => ({
          title: {
            Notice: 'Move-Out Status',
            Deposit: 'Security Deposit',
            Settlement: 'Deposit Settlement',
            Agreement: 'Financial Terms',
            History: 'Past Stay Summary',
          }[route.params.view],
        })}
      />
    </Stack.Navigator>
  );
}
export default ResidentNavigator;
