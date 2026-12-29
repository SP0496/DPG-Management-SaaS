import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { verifyInvitation } from '../../api/authApi';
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
  const tenant = route.name === 'MobileLogin' && (route.params?.portal === 'RESIDENT' || Boolean(linkedInvite));
  const [checking, setChecking] = useState(false);
  const busy = isSubmitting || checking;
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

    if (showInviteField) {
      if (!inviteCode.trim()) return setLocalError('Enter your invitation code.');
      setChecking(true);
      try {
        await verifyInvitation('+91' + phone, inviteCode.trim());
      } catch (error) {
        setLocalError(error instanceof Error ? error.message : 'Unable to verify your invitation. Try again.');
        return;
      } finally {
        setChecking(false);
      }
    }
    const ok = await requestOtp({
      phone,
      fullName: fullName.trim() || undefined,
      inviteCode: !registering && showInviteField ? inviteCode.trim() || undefined : undefined,
      ...(registering ? { registrationEmail: email.trim() } : {}),
    });
    if (ok) navigation.navigate('OtpVerification', { registering, tenant });
  };

  return (
    <PhoneAuthLayout tenant={tenant} tenantMasthead={tenant && !showInviteField} title={registering ? 'Create Your Owner Account' : showInviteField ? 'Enter Invitation Code' : 'Welcome Back'}
      subtitle={registering ? 'Get started with smarter PG management.' : showInviteField ? 'Paste the invite code sent by your PG owner and enter your invited mobile number.' : tenant ? 'Sign in with your registered mobile number to manage your stay.' : 'Sign in to manage your PG properties.'}
      onBack={navigation.canGoBack() ? () => { clearError(); navigation.goBack(); } : undefined}
      backDisabled={busy}>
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
      <AppInput label="Mobile Number" prefixText="+91" placeholder="Mobile number"
        autoComplete="tel-national" keyboardType="number-pad" maxLength={10} value={phone}
        onChangeText={(value) => { setPhone(value.replace(/\D/g, '')); clearError(); }}
        testID="mobile-phone-input" />
      {tenant && !showInviteField ? (
        <Text style={styles.helper}>
          We will send a 6-digit one-time password (OTP) to this number.
        </Text>
      ) : null}
      {!registering && showInviteField ? (
        <>
          <AppInput label="PG owner invitation code" iconName="ticket-outline"
            placeholder="Invitation code" autoCapitalize="none" autoCorrect={false}
            value={inviteCode} onChangeText={setInviteCode} testID="mobile-invite-code-input" />
        </>
      ) : null}
      <AuthAction label={busy ? 'Please wait…' : showInviteField ? 'Verify & Continue' : 'Continue with OTP'} onPress={handleSendOtp}
        loading={busy} disabled={phone.length !== 10} testID="send-otp-button" />
      {tenant ? (
        <AuthLink label={showInviteField ? 'Back to Sign In' : 'Have an invitation link? Verify here'}
          disabled={busy} onPress={() => { clearError(); setShowInviteField(!showInviteField); }} />
      ) : (
        <View style={styles.signup}>
          <Text style={styles.prompt}>{registering ? 'Already have an account?' : 'Don’t have an account?'}</Text>
          <AuthLink label={registering ? 'Login' : 'Sign Up'} disabled={busy}
            onPress={() => { clearError(); registering ? navigation.goBack() : navigation.navigate('OwnerRegistration'); }} />
        </View>
      )}
    </PhoneAuthLayout>
  );
};

const styles = StyleSheet.create({
  signup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  prompt: { fontSize: 14, color: PALETTE.muted },
  helper: { fontSize: 12, lineHeight: 17, color: PALETTE.muted, fontFamily: 'Inter', marginTop: -8 },
});
