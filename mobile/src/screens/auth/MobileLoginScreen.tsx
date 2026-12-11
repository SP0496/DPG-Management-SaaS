import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppInput } from '../../components/AppInput';
import { ErrorBanner } from '../../components/ErrorBanner';
import { useAuth } from '../../context/AuthContext';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { PALETTE } from '../../theme/colors';
import { isValidIndianMobile } from '../../utils/validation';
import { AuthAction, AuthLink, PhoneAuthLayout } from './PhoneAuthLayout';

type Props = NativeStackScreenProps<AuthStackParamList, 'MobileLogin' | 'OwnerRegistration'>;

export const MobileLoginScreen: React.FC<Props> = ({ navigation, route }) => {
  const registering = route.name === 'OwnerRegistration';
  const { requestOtp, isSubmitting, authError, clearAuthError } = useAuth();
  const linkedInvite = route.name === 'MobileLogin' ? route.params?.inviteCode : undefined;
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [inviteCode, setInviteCode] = useState(linkedInvite ?? '');
  const [showInviteField, setShowInviteField] = useState(Boolean(linkedInvite));
  const [localError, setLocalError] = useState<string>();

  useEffect(() => {
    if (!linkedInvite) return;
    setInviteCode(linkedInvite);
    setShowInviteField(true);
  }, [linkedInvite]);

  const clearError = () => {
    setLocalError(undefined);
    clearAuthError();
  };

  const handleSendOtp = async () => {
    clearError();
    if (registering && fullName.trim().length < 2) {
      setLocalError('Enter your full name.');
      return;
    }
    if (registering && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setLocalError('Enter a valid email address.');
      return;
    }
    if (!isValidIndianMobile(phone)) {
      setLocalError('Enter a valid 10-digit Indian mobile number starting with 6-9.');
      return;
    }

    const ok = await requestOtp({
      phone,
      fullName: fullName.trim() || undefined,
      inviteCode: !registering && showInviteField ? inviteCode.trim() || undefined : undefined,
      ...(registering ? { registrationEmail: email.trim() } : {}),
    });
    if (ok) navigation.navigate('OtpVerification', { registering });
  };

  return (
    <PhoneAuthLayout title={registering ? 'Create your account' : 'Welcome back'}
      subtitle={registering ? 'Register your GrihaSutra owner account' : linkedInvite ? 'Verify the mobile number your PG owner invited' : 'Log in to your account'}
      onBack={registering ? () => { clearError(); navigation.goBack(); } : undefined} backDisabled={isSubmitting}>
      {localError || authError ? <ErrorBanner message={localError || authError || ''} onDismiss={clearError} /> : null}
      {registering ? (
        <>
          <AppInput label="Full name" iconName="person-outline" placeholder="Full name"
            autoComplete="name" autoCapitalize="words" maxLength={120} value={fullName}
            onChangeText={(value) => { setFullName(value); clearError(); }} testID="mobile-fullname-input" />
          <AppInput label="Email address" iconName="mail-outline" placeholder="Email address"
            autoComplete="email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            maxLength={255} value={email} onChangeText={(value) => { setEmail(value); clearError(); }}
            testID="registration-email-input" />
        </>
      ) : null}
      <AppInput label="Phone number" hideLabel={!registering} prefixText="+91" placeholder="Mobile number"
        autoComplete="tel-national" keyboardType="number-pad" maxLength={10} value={phone}
        onChangeText={(value) => { setPhone(value.replace(/\D/g, '')); clearError(); }}
        testID="mobile-phone-input" />
      {!registering && showInviteField ? (
        <>
          <AppInput label="Full name (optional)" iconName="person-outline" placeholder="Full name"
            autoComplete="name" autoCapitalize="words" maxLength={120} value={fullName}
            onChangeText={setFullName} testID="mobile-fullname-input" />
          <AppInput label="PG owner invitation code" iconName="ticket-outline"
            placeholder="Invitation code" autoCapitalize="none" autoCorrect={false}
            value={inviteCode} onChangeText={setInviteCode} testID="mobile-invite-code-input" />
        </>
      ) : null}
      <AuthAction label={isSubmitting ? 'Sending OTP…' : 'Get OTP'} onPress={handleSendOtp}
        loading={isSubmitting} disabled={phone.length !== 10} testID="send-otp-button" />
      {!registering ? (
        <>
          <View style={styles.signup}>
            <Text style={styles.prompt}>Don’t have an account?</Text>
            <AuthLink label="Sign up" disabled={isSubmitting}
              onPress={() => { clearError(); navigation.navigate('OwnerRegistration'); }} />
          </View>
          <AuthLink label={showInviteField ? 'Hide Resident Invite Code' : 'Have a Resident Invite Code?'}
            disabled={isSubmitting} onPress={() => setShowInviteField(!showInviteField)} />
        </>
      ) : null}
    </PhoneAuthLayout>
  );
};

const styles = StyleSheet.create({
  signup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  prompt: { fontSize: 14, color: PALETTE.muted },
});
