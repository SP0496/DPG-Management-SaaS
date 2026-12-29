import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { PortalScreen } from '../screens/auth/PortalScreen';
import { MobileLoginScreen } from '../screens/auth/MobileLoginScreen';
import { OtpVerificationScreen } from '../screens/auth/OtpVerificationScreen';
import { PALETTE } from '../theme/colors';

export type AuthStackParamList = {
  Portal: undefined;
  MobileLogin: { inviteCode?: string; portal?: 'OWNER' | 'RESIDENT' } | undefined;
  OwnerRegistration: undefined;
  OtpVerification: { registering: boolean; tenant: boolean } | undefined;
};

const Stack = createNativeStackNavigator<AuthStackParamList>();

export const AuthNavigator: React.FC = () => {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: PALETTE.neutral },
      }}
    >
      <Stack.Screen name="Portal" component={PortalScreen} />
      <Stack.Screen
        name="MobileLogin"
        component={MobileLoginScreen}
        options={{ title: 'GrihaSutra' }}
      />
      <Stack.Screen name="OwnerRegistration" component={MobileLoginScreen} />
      <Stack.Screen
        name="OtpVerification"
        component={OtpVerificationScreen}
        options={{ title: 'OTP Verification' }}
      />
    </Stack.Navigator>
  );
};
