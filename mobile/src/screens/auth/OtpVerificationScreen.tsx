import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppInput } from '../../components/AppInput';
import { ErrorBanner } from '../../components/ErrorBanner';
import { useAuth } from '../../context/AuthContext';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { PALETTE } from '../../theme/colors';
import { AuthAction, AuthLink, PhoneAuthLayout } from './PhoneAuthLayout';

type Props = NativeStackScreenProps<AuthStackParamList, 'OtpVerification'>;

export const OtpVerificationScreen: React.FC<Props> = ({ navigation, route }) => {
  const { pendingPhone, resendCooldown, isSubmitting, authError, clearAuthError, verifyOtp, resendOtp } = useAuth();
  const [otp, setOtp] = useState('');
  const [sentAgain, setSentAgain] = useState(false);
  const back = () => { clearAuthError(); navigation.goBack(); };

  return (
    <PhoneAuthLayout title="Verify your mobile number"
      subtitle={pendingPhone ? `Enter the 6-digit code sent to +91 ${pendingPhone}.` : 'Go back to request a new code.'}
      onBack={back} backDisabled={isSubmitting}>
      {authError ? <ErrorBanner message={authError} onDismiss={clearAuthError} /> : null}
      {sentAgain && !authError ? <Text accessibilityLiveRegion="polite" style={styles.status}>A new code was sent.</Text> : null}
      <AppInput label="6-digit verification code" iconName="lock-closed-outline"
        placeholder="Enter your code" keyboardType="number-pad" autoComplete="sms-otp"
        textContentType="oneTimeCode" maxLength={6} value={otp} testID="otp-input"
        onChangeText={(value) => { setOtp(value.replace(/\D/g, '')); clearAuthError(); }} />
      <AuthAction label={isSubmitting ? 'Checking code…' : route.params?.registering ? 'Verify & Create Account' : 'Verify & Login'}
        onPress={() => { setSentAgain(false); void verifyOtp(otp); }}
        disabled={!pendingPhone || otp.length !== 6} loading={isSubmitting} testID="verify-otp-button" />
      <AuthLink label={resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
        testID="resend-otp-button" disabled={!pendingPhone || resendCooldown > 0 || isSubmitting}
        onPress={async () => {
          if (await resendOtp()) { setOtp(''); setSentAgain(true); }
        }} />
      <AuthLink label="Change Mobile Number" onPress={back} disabled={isSubmitting} />
    </PhoneAuthLayout>
  );
};

const styles = StyleSheet.create({ status: { color: PALETTE.primary, textAlign: 'center', fontWeight: '600' } });
