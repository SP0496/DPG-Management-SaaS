import React, { useEffect, useRef, useState } from 'react';
import {
  NativeSyntheticEvent,
  StyleSheet,
  Text,
  TextInput,
  TextInputKeyPressEventData,
  View,
  useWindowDimensions,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ErrorBanner } from '../../components/ErrorBanner';
import { useAuth } from '../../context/AuthContext';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { PALETTE } from '../../theme/colors';
import { AuthAction, AuthLink, PhoneAuthLayout } from './PhoneAuthLayout';

type Props = NativeStackScreenProps<AuthStackParamList, 'OtpVerification'>;

const OTP_LENGTH = 6;
const EMPTY_DIGITS = (): string[] => Array(OTP_LENGTH).fill('');

export const OtpVerificationScreen: React.FC<Props> = ({ navigation, route }) => {
  const { pendingPhone, resendCooldown, isSubmitting, authError, clearAuthError, verifyOtp, resendOtp } = useAuth();
  const [digits, setDigits] = useState<string[]>(EMPTY_DIGITS);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [sentAgain, setSentAgain] = useState(false);
  const inputRefs = useRef<Array<TextInput | null>>([]);
  const submitLockRef = useRef(false);
  const { width, fontScale } = useWindowDimensions();
  const tenant = route.params?.tenant;
  const otp = digits.join('');
  const isComplete = digits.every((d) => d.length === 1);
  const back = () => { clearAuthError(); navigation.goBack(); };

  useEffect(() => {
    if (!isSubmitting) {
      submitLockRef.current = false;
    }
  }, [isSubmitting]);

  const focusBox = (index: number) => {
    const clamped = Math.max(0, Math.min(OTP_LENGTH - 1, index));
    setFocusedIndex(clamped);
    inputRefs.current[clamped]?.focus();
  };

  const resetBoxes = () => {
    setDigits(EMPTY_DIGITS());
    focusBox(0);
  };

  const handleDigitChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, '');
    if (authError) clearAuthError();

    if (cleaned.length === 0) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (cleaned.length >= OTP_LENGTH) {
      const six = cleaned.slice(0, OTP_LENGTH).split('');
      setDigits(six);
      focusBox(OTP_LENGTH - 1);
      return;
    }

    if (cleaned.length === 1) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = cleaned;
        return next;
      });
      if (index < OTP_LENGTH - 1) {
        focusBox(index + 1);
      }
      return;
    }

    // 2..5 digits: either typing over a filled box (appended by Android EditText) or partial paste
    setDigits((prev) => {
      const next = [...prev];
      const existing = prev[index];
      if (existing && cleaned.length === 2) {
        next[index] = cleaned.startsWith(existing) ? cleaned[1] : cleaned[0];
      } else {
        for (let offset = 0; offset < cleaned.length && index + offset < OTP_LENGTH; offset += 1) {
          next[index + offset] = cleaned[offset];
        }
      }
      return next;
    });
    const nextFocus =
      digits[index] && cleaned.length === 2 ? index + 1 : index + cleaned.length;
    focusBox(Math.min(nextFocus, OTP_LENGTH - 1));
  };

  const handleKeyPress = (
    index: number,
    event: NativeSyntheticEvent<TextInputKeyPressEventData>
  ) => {
    if (event.nativeEvent.key !== 'Backspace') return;
    if (authError) clearAuthError();

    if (digits[index]) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (index > 0) {
      setDigits((prev) => {
        const next = [...prev];
        next[index - 1] = '';
        return next;
      });
      focusBox(index - 1);
    }
  };

  const handleSubmit = () => {
    if (!pendingPhone || !isComplete || isSubmitting || submitLockRef.current) return;
    submitLockRef.current = true;
    setSentAgain(false);
    void Promise.resolve(verifyOtp(otp)).finally(() => {
      submitLockRef.current = false;
    });
  };

  return (
    <PhoneAuthLayout tenant={tenant} tenantMasthead={Boolean(tenant)} title={tenant ? 'Enter 6-digit OTP' : 'Verify Your Mobile Number'}
      subtitle={!tenant && pendingPhone ? 'Enter the 6-digit verification code sent to' : pendingPhone ? `Enter the 6-digit code sent to +91 •••••• ${pendingPhone.slice(-4)}.` : 'Go back to request a new code.'}
      onBack={navigation.canGoBack() ? back : undefined} backDisabled={isSubmitting}>
      {!tenant && pendingPhone && (
        <View style={styles.phoneRow}>
          <Text style={styles.phone}>+91 •••••• {pendingPhone.slice(-4)}</Text>
          <AuthLink label="Change Number" onPress={back} disabled={isSubmitting} />
        </View>
      )}
      {tenant && authError ? <ErrorBanner message={authError} onDismiss={clearAuthError} /> : null}
      {sentAgain && !authError ? <Text accessibilityLiveRegion="polite" style={styles.status}>A new code was sent.</Text> : null}
      <View>
        {tenant && <Text style={styles.label}>One-Time Password</Text>}
        <View style={[styles.codeRow, !tenant && width / fontScale < 360 && { gap: 6 }]}>
          {digits.map((digit, i) => (
            <TextInput
              key={i}
              ref={(el) => {
                inputRefs.current[i] = el;
              }}
              accessibilityLabel={i === 0 ? '6-digit verification code' : `Verification code digit ${i + 1} of 6`}
              keyboardType="number-pad"
              autoComplete="sms-otp"
              textContentType="oneTimeCode"
              autoFocus={i === 0}
              value={digit}
              editable={!isSubmitting}
              selectTextOnFocus
              textAlign="center"
              testID={i === 0 ? 'otp-input' : `otp-input-${i}`}
              onFocus={() => setFocusedIndex(i)}
              onChangeText={(value) => handleDigitChange(i, value)}
              onKeyPress={(event) => handleKeyPress(i, event)}
              style={[
                styles.digit,
                styles.character,
                !tenant && { minWidth: 0, height: Math.max(56, 34 * fontScale) },
                i === focusedIndex && !isSubmitting && styles.current,
                !!authError && styles.invalid,
              ]}
            />
          ))}
        </View>
        {tenant ? (
          <Text style={styles.helper}>Supports automatic focus progression and SMS paste.</Text>
        ) : null}
      </View>
      {!tenant && authError ? <ErrorBanner message={authError} onDismiss={clearAuthError} /> : null}
      <AuthAction label={isSubmitting ? 'Checking code…' : tenant ? 'Verify OTP' : 'Verify & Continue'}
        onPress={handleSubmit}
        disabled={!pendingPhone || !isComplete} loading={isSubmitting} testID="verify-otp-button" />
      {tenant ? (
        <View style={styles.resendRow}>
          <Text style={styles.resendHint}>
            {resendCooldown > 0
              ? `Resend available in ${String(Math.floor(resendCooldown / 60)).padStart(2, '0')}:${String(resendCooldown % 60).padStart(2, '0')}`
              : 'Didn’t receive the code?'}
          </Text>
          <AuthLink
            label="Resend OTP"
            testID="resend-otp-button"
            disabled={!pendingPhone || resendCooldown > 0 || isSubmitting}
            onPress={async () => {
              if (await resendOtp()) {
                resetBoxes();
                setSentAgain(true);
              }
            }}
          />
        </View>
      ) : (
        <>
          <Text style={styles.prompt}>Didn't receive the code?</Text>
          <AuthLink label={resendCooldown > 0 ? `Resend OTP in ${String(Math.floor(resendCooldown / 60)).padStart(2, '0')}:${String(resendCooldown % 60).padStart(2, '0')}` : 'Resend OTP'}
            testID="resend-otp-button" disabled={!pendingPhone || resendCooldown > 0 || isSubmitting}
            onPress={async () => {
              if (await resendOtp()) {
                resetBoxes();
                setSentAgain(true);
              }
            }} />
        </>
      )}
      {tenant && <AuthLink label="Change Mobile Number" onPress={back} disabled={isSubmitting} />}
    </PhoneAuthLayout>
  );
};

const styles = StyleSheet.create({
  label: { fontFamily: 'InterMedium', color: PALETTE.primary, marginBottom: 10 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 },
  phone: { fontFamily: 'InterSemiBold', fontSize: 16, color: PALETTE.primary },
  prompt: { textAlign: 'center', fontFamily: 'Inter', color: PALETTE.muted },
  codeRow: { flexDirection: 'row', gap: 8 },
  digit: {
    flex: 1,
    height: 56,
    padding: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.secondary,
    textAlign: 'center',
  },
  current: { borderWidth: 2, borderColor: PALETTE.brand },
  invalid: { borderColor: '#DC2626' },
  character: { fontFamily: 'SourceCodePro', fontSize: 22, color: PALETTE.primary },
  status: { color: PALETTE.primary, textAlign: 'center', fontWeight: '600' },
  helper: { fontSize: 12, lineHeight: 17, color: PALETTE.muted, fontFamily: 'Inter', marginTop: 8 },
  resendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 },
  resendHint: { fontSize: 13, color: PALETTE.muted, fontFamily: 'Inter' },
});
