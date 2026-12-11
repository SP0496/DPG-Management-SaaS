import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MobileLoginScreen } from '../screens/auth/MobileLoginScreen';
import { OtpVerificationScreen } from '../screens/auth/OtpVerificationScreen';
import { PALETTE } from '../theme/colors';

export type AuthStackParamList = {
  MobileLogin: { inviteCode: string } | undefined;
  OwnerRegistration: undefined;
  OtpVerification: { registering: boolean } | undefined;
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
