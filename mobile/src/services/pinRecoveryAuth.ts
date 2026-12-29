import {
  logoutBackendSession,
  requestBackendOtp,
  verifyBackendOtpWithServer,
  verifyFirebaseTokenWithBackend,
} from '../api/authApi';
import { isBackendOtpAuthEnabled } from '../config/authConfig';
import type { AuthUser } from '../types/domain';
import {
  formatIndianPhoneE164,
  mapBackendOtpError,
  validateOtpCode,
} from './backendOtpAuth';
import type { PhoneConfirmationHandle } from './firebasePhoneAuth';

export type PinRecoveryChallenge =
  | {
      provider: 'backend';
      phone: string;
      challengeId: string;
      resendCooldownSeconds: number;
    }
  | {
      provider: 'firebase';
      phone: string;
      confirmation: PhoneConfirmationHandle;
    };

function getFirebasePhoneAuthModule(): typeof import('./firebasePhoneAuth') {
  // Lazy load so backend-OTP builds never evaluate @react-native-firebase/auth
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('./firebasePhoneAuth') as typeof import('./firebasePhoneAuth');
}

function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export async function requestPinRecoveryOtp(phone: string): Promise<PinRecoveryChallenge> {
  const digits = normalizePhoneDigits(phone);
  if (isBackendOtpAuthEnabled()) {
    try {
      const e164 = formatIndianPhoneE164(digits);
      const res = await requestBackendOtp({ phone: e164 });
      return {
        provider: 'backend',
        phone: e164,
        challengeId: res.challengeId,
        resendCooldownSeconds: res.resendCooldownSeconds,
      };
    } catch (error) {
      throw new Error(mapBackendOtpError(error));
    }
  }

  const { sendFirebasePhoneOtp } = getFirebasePhoneAuthModule();
  const confirmation = await sendFirebasePhoneOtp(digits, false);
  return {
    provider: 'firebase',
    phone: digits,
    confirmation,
  };
}

export async function verifyPinRecoveryOtp(
  challenge: PinRecoveryChallenge | null,
  otpInput: string,
  currentUser: Pick<AuthUser, 'id' | 'phone'> | null
): Promise<void> {
  if (!challenge) {
    throw new Error('Request a verification code first.');
  }
  if (!currentUser?.id || !currentUser?.phone) {
    throw new Error('No signed-in account found for PIN recovery.');
  }

  const cleanedOtp = validateOtpCode(otpInput);
  const expectedDigits = normalizePhoneDigits(currentUser.phone);
  const challengeDigits = normalizePhoneDigits(challenge.phone);
  if (challengeDigits !== expectedDigits) {
    throw new Error('Verification code does not match the signed-in account.');
  }

  let verifiedSession: { user: AuthUser; refreshToken?: string } | null = null;
  try {
    if (challenge.provider === 'backend') {
      verifiedSession = await verifyBackendOtpWithServer({
        phone: challenge.phone,
        otp: cleanedOtp,
        challengeId: challenge.challengeId,
      });
    } else {
      const { confirmFirebaseOtpAndGetIdToken } = getFirebasePhoneAuthModule();
      const firebaseIdToken = await confirmFirebaseOtpAndGetIdToken(
        challenge.confirmation,
        cleanedOtp
      );
      verifiedSession = await verifyFirebaseTokenWithBackend({ firebaseIdToken });
    }

    const verifiedDigits = normalizePhoneDigits(verifiedSession.user.phone || '');
    if (
      verifiedSession.user.id !== currentUser.id ||
      verifiedDigits !== expectedDigits
    ) {
      throw new Error('Verification code does not match the signed-in account.');
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === 'Verification code does not match the signed-in account.'
    ) {
      throw error;
    }
    throw new Error(mapBackendOtpError(error));
  } finally {
    if (verifiedSession?.refreshToken) {
      // Avoid leaving an orphaned refresh session row after PIN-recovery identity check
      await logoutBackendSession(verifiedSession.refreshToken);
    }
  }
}
