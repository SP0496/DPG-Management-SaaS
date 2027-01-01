import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ApiClientError, registerApiAuthHooks } from '../api/apiClient';
import {
  deleteMyAccount,
  fetchCurrentBackendUser,
  logoutBackendSession,
  requestBackendOtp,
  updateMyAccountName,
  verifyBackendOtpWithServer,
  verifyFirebaseTokenWithBackend,
} from '../api/authApi';
import { isBackendOtpAuthEnabled } from '../config/authConfig';
import { formatIndianPhoneE164, mapBackendOtpError } from '../services/backendOtpAuth';
import type { PhoneConfirmationHandle } from '../services/firebasePhoneAuth';
import {
  clearStoredAuthSession,
  loadStoredAuthSession,
  saveStoredAuthSession,
} from '../services/sessionStorage';
import { resetFcmRegistrationState, unregisterFcmDeviceToken } from '../services/fcmNotifications';
import { clearAllLocalSecurity } from '../services/appSecurityService';
import { AuthSessionData, AuthUser } from '../types/domain';
import { isValidIndianMobile, isValidOtp } from '../utils/validation';

interface RequestOtpParams {
  registrationEmail?: string;
  phone: string;
  fullName?: string;
  inviteCode?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isBootstrapping: boolean;
  isSubmitting: boolean;
  isAuthenticated: boolean;
  pendingPhone: string | null;
  resendCooldown: number;
  authError: string | null;
  isNewUserSession: boolean;
  clearAuthError: () => void;
  requestOtp: (params: RequestOtpParams) => Promise<boolean>;
  resendOtp: () => Promise<boolean>;
  verifyOtp: (otp: string) => Promise<boolean>;
  updateAccountFullName: (fullName: string) => Promise<AuthUser>;
  signOut: () => Promise<void>;
  deleteAccount: (reason?: string) => Promise<void>;
}

const RESEND_COUNTDOWN_SECONDS = 30;

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function extractReadableError(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

function getFirebasePhoneAuthModule(): typeof import('../services/firebasePhoneAuth') {
  // Lazy load so backend-OTP startup skips @react-native-firebase/auth evaluation
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../services/firebasePhoneAuth') as typeof import('../services/firebasePhoneAuth');
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [pendingPhone, setPendingPhone] = useState<string | null>(null);
  const [pendingRegistrationEmail, setPendingRegistrationEmail] = useState<string>();
  const [pendingFullName, setPendingFullName] = useState<string | undefined>(undefined);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | undefined>(undefined);
  const [resendCooldown, setResendCooldown] = useState<number>(0);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isNewUserSession, setIsNewUserSession] = useState<boolean>(false);

  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const confirmationRef = useRef<PhoneConfirmationHandle | null>(null);
  const challengeIdRef = useRef<string | null>(null);

  const wipeLocalSession = useCallback(async () => {
    accessTokenRef.current = null;
    refreshTokenRef.current = null;
    confirmationRef.current = null;
    challengeIdRef.current = null;
    setUser(null);
    setPendingPhone(null);
    setPendingFullName(undefined);
          setPendingRegistrationEmail(undefined);
    setPendingInviteCode(undefined);
    setIsNewUserSession(false);
    await clearStoredAuthSession();
  }, []);

  const persistSession = useCallback(async (session: AuthSessionData) => {
    accessTokenRef.current = session.accessToken;
    refreshTokenRef.current = session.refreshToken;
    setUser(session.user);
    setIsNewUserSession(Boolean(session.newUser));
    await saveStoredAuthSession(session);
  }, []);

  useEffect(() => {
    registerApiAuthHooks({
      getAccessToken: () => accessTokenRef.current,
      getRefreshToken: () => refreshTokenRef.current,
      onTokensRefreshed: async (session) => {
        await persistSession(session);
      },
      onUnauthorizedPermanent: async () => {
        if (!isBackendOtpAuthEnabled()) {
          const { signOutFirebaseAuth } = getFirebasePhoneAuthModule();
          await signOutFirebaseAuth();
        }
        await wipeLocalSession();
      },
    });

    return () => {
      registerApiAuthHooks(null);
    };
  }, [persistSession, wipeLocalSession]);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        const stored = await loadStoredAuthSession();
        if (!stored) {
          return;
        }
        accessTokenRef.current = stored.accessToken;
        refreshTokenRef.current = stored.refreshToken;
        // Re-verify identity and authoritative role with Spring Boot backend
        const verifiedUser = await fetchCurrentBackendUser();
        if (active) {
          setUser(verifiedUser);
          const isUnchangedSession =
            accessTokenRef.current === stored.accessToken &&
            refreshTokenRef.current === stored.refreshToken &&
            stored.user.id === verifiedUser.id &&
            stored.user.role === verifiedUser.role &&
            stored.user.fullName === verifiedUser.fullName &&
            stored.user.phone === verifiedUser.phone &&
            stored.user.email === verifiedUser.email &&
            stored.user.active === verifiedUser.active;
          if (!isUnchangedSession) {
            await saveStoredAuthSession({
              accessToken: accessTokenRef.current ?? stored.accessToken,
              refreshToken: refreshTokenRef.current ?? stored.refreshToken,
              user: verifiedUser,
            });
          }
        }
      } catch {
        if (active) {
          await wipeLocalSession();
        }
      } finally {
        if (active) {
          setIsBootstrapping(false);
        }
      }
    };

    bootstrap();
    return () => {
      active = false;
    };
  }, [wipeLocalSession]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const requestOtp = useCallback(
    async ({ phone, fullName, inviteCode, registrationEmail }: RequestOtpParams): Promise<boolean> => {
      const digits = phone.replace(/\D/g, '');
      if (!isValidIndianMobile(digits)) {
        setAuthError('Enter a valid 10-digit Indian mobile number starting with 6-9.');
        return false;
      }

      setAuthError(null);
      setIsSubmitting(true);

      if (isBackendOtpAuthEnabled()) {
        try {
          const e164 = formatIndianPhoneE164(digits);
          const res = await requestBackendOtp({
            phone: e164,
            fullName: fullName?.trim() ? fullName.trim() : undefined,
            inviteCode: inviteCode?.trim() ? inviteCode.trim() : undefined,
          });
          challengeIdRef.current = res.challengeId;
          setPendingPhone(digits);
          setPendingRegistrationEmail(registrationEmail);
          setPendingFullName(fullName?.trim() ? fullName.trim() : undefined);
          setPendingInviteCode(inviteCode?.trim() ? inviteCode.trim() : undefined);
          setResendCooldown(res.resendCooldownSeconds ?? RESEND_COUNTDOWN_SECONDS);
          return true;
        } catch (error) {
          setAuthError(mapBackendOtpError(error));
          return false;
        } finally {
          setIsSubmitting(false);
        }
      }

      try {
        const { sendFirebasePhoneOtp } = getFirebasePhoneAuthModule();
        const confirmation = await sendFirebasePhoneOtp(digits, false);
        confirmationRef.current = confirmation;
        setPendingPhone(digits);
          setPendingRegistrationEmail(registrationEmail);
        setPendingFullName(fullName?.trim() ? fullName.trim() : undefined);
        setPendingInviteCode(inviteCode?.trim() ? inviteCode.trim() : undefined);
        setResendCooldown(RESEND_COUNTDOWN_SECONDS);
        return true;
      } catch (error) {
        setAuthError(extractReadableError(error, 'Failed to send Firebase SMS OTP.'));
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    []
  );

  const resendOtp = useCallback(async (): Promise<boolean> => {
    if (!pendingPhone) {
      setAuthError('Enter your mobile number again to start a new OTP session.');
      return false;
    }
    if (resendCooldown > 0) {
      return false;
    }

    setAuthError(null);
    setIsSubmitting(true);

    if (isBackendOtpAuthEnabled()) {
      try {
        const e164 = formatIndianPhoneE164(pendingPhone);
        const res = await requestBackendOtp({
          phone: e164,
          fullName: pendingFullName,
          inviteCode: pendingInviteCode,
        });
        challengeIdRef.current = res.challengeId;
        setResendCooldown(res.resendCooldownSeconds ?? RESEND_COUNTDOWN_SECONDS);
        return true;
      } catch (error) {
        setAuthError(mapBackendOtpError(error));
        return false;
      } finally {
        setIsSubmitting(false);
      }
    }

    try {
      const { sendFirebasePhoneOtp } = getFirebasePhoneAuthModule();
      const confirmation = await sendFirebasePhoneOtp(pendingPhone, true);
      confirmationRef.current = confirmation;
      setResendCooldown(RESEND_COUNTDOWN_SECONDS);
      return true;
    } catch (error) {
      setAuthError(extractReadableError(error, 'Failed to resend OTP. Please try again.'));
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }, [pendingFullName, pendingInviteCode, pendingPhone, resendCooldown]);

  const verifyOtp = useCallback(
    async (otp: string): Promise<boolean> => {
      const persistVerifiedSession = async (session: AuthSessionData) => {
        if (pendingRegistrationEmail && session.user.role !== 'OWNER') {
          throw new Error('Owner registration did not return an Owner account. Contact support before trying again.');
        }
        if (pendingInviteCode && session.user.role !== 'RESIDENT') {
          throw new Error('This invitation requires a Resident account.');
        }
        await persistSession(session);
      };
      const normalizedOtp = otp.trim();
      if (!isValidOtp(normalizedOtp)) {
        setAuthError('Enter the 6-digit verification code sent via SMS.');
        return false;
      }

      setAuthError(null);
      setIsSubmitting(true);

      if (isBackendOtpAuthEnabled()) {
        if (!pendingPhone) {
          setAuthError('OTP session expired. Enter your mobile number again.');
          setIsSubmitting(false);
          return false;
        }
        try {
          const e164 = formatIndianPhoneE164(pendingPhone);
          const session = await verifyBackendOtpWithServer({
            phone: e164,
            otp: normalizedOtp,
            challengeId: challengeIdRef.current ?? undefined,
            fullName: pendingFullName,
            ...(pendingRegistrationEmail ? { registrationEmail: pendingRegistrationEmail } : {}),
            inviteCode: pendingInviteCode,
          });
          await persistVerifiedSession(session);
          challengeIdRef.current = null;
          setPendingPhone(null);
          setPendingFullName(undefined);
          setPendingRegistrationEmail(undefined);
          setPendingInviteCode(undefined);
          return true;
        } catch (error) {
          setAuthError(mapBackendOtpError(error));
          return false;
        } finally {
          setIsSubmitting(false);
        }
      }

      try {
        const { confirmFirebaseOtpAndGetIdToken } = getFirebasePhoneAuthModule();
        const firebaseIdToken = await confirmFirebaseOtpAndGetIdToken(
          confirmationRef.current,
          normalizedOtp
        );
        const session = await verifyFirebaseTokenWithBackend({
          firebaseIdToken,
          fullName: pendingFullName,
            ...(pendingRegistrationEmail ? { registrationEmail: pendingRegistrationEmail } : {}),
          inviteCode: pendingInviteCode,
        });
        await persistVerifiedSession(session);
        confirmationRef.current = null;
        setPendingPhone(null);
        setPendingFullName(undefined);
          setPendingRegistrationEmail(undefined);
        setPendingInviteCode(undefined);
        return true;
      } catch (error) {
        setAuthError(
          extractReadableError(error, 'Unable to verify OTP or complete backend sign-in.')
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [pendingFullName, pendingInviteCode, pendingPhone, pendingRegistrationEmail, persistSession]
  );

  const updateAccountFullName = useCallback(async (fullName: string): Promise<AuthUser> => {
    const updated = await updateMyAccountName(fullName);
    setUser(updated);
    if (accessTokenRef.current && refreshTokenRef.current) {
      await saveStoredAuthSession({
        accessToken: accessTokenRef.current,
        refreshToken: refreshTokenRef.current,
        user: updated,
      });
    }
    return updated;
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setIsSubmitting(true);
    try {
      await unregisterFcmDeviceToken();
      await logoutBackendSession(refreshTokenRef.current);
      if (!isBackendOtpAuthEnabled()) {
        const { signOutFirebaseAuth } = getFirebasePhoneAuthModule();
        await signOutFirebaseAuth();
      }
    } finally {
      await wipeLocalSession();
      await clearAllLocalSecurity();
      setAuthError(null);
      setIsSubmitting(false);
    }
  }, [wipeLocalSession]);

  const deleteAccount = useCallback(
    async (reason?: string): Promise<void> => {
      setIsSubmitting(true);
      try {
        await deleteMyAccount(reason);
        // Backend already deletes device_tokens atomically; avoid calling deactivateDeviceToken with a revoked JWT.
        resetFcmRegistrationState();
        if (!isBackendOtpAuthEnabled()) {
          try {
            const { signOutFirebaseAuth } = getFirebasePhoneAuthModule();
            await signOutFirebaseAuth();
          } catch {
            // Proceeding with local session wipe after backend deletion succeeded
          }
        }
        await wipeLocalSession();
        await clearAllLocalSecurity();
        setAuthError(null);
      } finally {
        setIsSubmitting(false);
      }
    },
    [wipeLocalSession]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isBootstrapping,
        isSubmitting,
        isAuthenticated: Boolean(user),
        pendingPhone,
        resendCooldown,
        authError,
        isNewUserSession,
        clearAuthError,
        requestOtp,
        resendOtp,
        verifyOtp,
        updateAccountFullName,
        signOut,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
