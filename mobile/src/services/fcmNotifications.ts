import { Platform } from 'react-native';
import { ApiClientError } from '../api/apiClient';
import { pgApi } from '../api/pgApi';

type MessagingModule = () => {
  requestPermission?: () => Promise<number>;
  getToken?: () => Promise<string>;
  deleteToken?: () => Promise<void>;
  onNotificationOpenedApp?: (cb: () => void) => () => void;
  getInitialNotification?: () => Promise<unknown>;
  onMessage?: (cb: (remoteMessage: { data?: Record<string, string> }) => void) => () => void;
  onTokenRefresh?: (cb: (token: string) => void) => () => void;
};

let lastRegisteredToken: string | null = null;
let lastSyncedUserTokenKey: string | null = null;
// Ignore late permission/token results for an account that has already signed out.
let sessionVersion = 0;
const registrations = new Set<Promise<void>>();
let syncInFlight: Promise<string | null> | null = null;

function resolveMessagingModule(): MessagingModule | null {
  try {
    // Dynamic require prevents crash when native messaging module is absent (Expo Go / Jest)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-firebase/messaging');
    return (mod?.default ?? mod) as MessagingModule;
  } catch {
    return null;
  }
}

async function registerTokenSafely(
  token: string,
  userId?: string,
  messaging?: ReturnType<MessagingModule>,
): Promise<void> {
  const version = sessionVersion;
  const userTokenKey = `${userId ?? 'anon'}:${token}`;
  if (lastSyncedUserTokenKey === userTokenKey) {
    return;
  }
  const registration = pgApi.registerDeviceToken({
    token,
    platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
  });
  registrations.add(registration);
  try {
    await registration;
    lastSyncedUserTokenKey = userTokenKey;
  } catch (error) {
    // 409: the token still belongs to another account. Get a new one and register it once.
    if (error instanceof ApiClientError && error.status === 409) {
      if (!messaging?.deleteToken || version !== sessionVersion) return;
      await messaging.deleteToken();
      const fresh = await messaging.getToken?.();
      if (!fresh || version !== sessionVersion) return;
      lastRegisteredToken = fresh;
      await registerTokenSafely(fresh, userId);
      return;
    }
    throw error;
  } finally {
    registrations.delete(registration);
  }
}

export async function syncFcmDeviceToken(userId?: string): Promise<string | null> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return null;
  }
  if (syncInFlight) {
    return syncInFlight;
  }
  const messagingFactory = resolveMessagingModule();
  if (!messagingFactory) {
    return null;
  }

  const version = sessionVersion;
  syncInFlight = (async () => {
    try {
      const messaging = messagingFactory();
      await messaging.requestPermission?.();
      if (version !== sessionVersion) return null;
      const token = await messaging.getToken?.();
      if (version !== sessionVersion || !token) return null;
      lastRegisteredToken = token;
      await registerTokenSafely(token, userId, messaging);
      return lastRegisteredToken;
    } catch {
      return null;
    } finally {
      if (version === sessionVersion) syncInFlight = null;
    }
  })();

  return syncInFlight;
}

export function subscribeForegroundPushUpdates(onPaymentOrInvoiceEvent: () => void): () => void {
  const messagingFactory = resolveMessagingModule();
  if (!messagingFactory) {
    return () => undefined;
  }
  try {
    const messaging = messagingFactory();
    const unsubMsg = messaging.onMessage?.(() => {
      onPaymentOrInvoiceEvent();
    });
    const version = sessionVersion;
    const unsubToken = messaging.onTokenRefresh?.((newToken: string) => {
      if (version !== sessionVersion) return;
      lastRegisteredToken = newToken;
      lastSyncedUserTokenKey = null;
      registerTokenSafely(newToken).catch(() => undefined);
    });
    return () => {
      unsubMsg?.();
      unsubToken?.();
    };
  } catch {
    return () => undefined;
  }
}

// Always open the signed-in account's inbox. Never accept a route or record from the push payload.
export function subscribeNotificationOpens(openInbox: () => void) {
  let current = true;
  const factory = resolveMessagingModule();
  if (!factory) return () => undefined;
  try {
    const messaging = factory();
    const unsubscribe = messaging.onNotificationOpenedApp?.(openInbox);
    messaging.getInitialNotification?.().then(message => {
      if (current && message) openInbox();
    }).catch(() => undefined);
    return () => {
      current = false;
      unsubscribe?.();
    };
  } catch {
    return () => undefined;
  }
}

export function resetFcmRegistrationState(): void {
  sessionVersion++;
  syncInFlight = null;
  lastSyncedUserTokenKey = null;
  lastRegisteredToken = null;
}

export async function unregisterFcmDeviceToken(): Promise<void> {
  sessionVersion++;
  syncInFlight = null;
  // Complete outstanding writes before deactivation, while the session can still authorize it.
  if (registrations.size > 0) await Promise.allSettled(registrations);
  lastSyncedUserTokenKey = null;
  if (!lastRegisteredToken) return;
  const tok = lastRegisteredToken;
  lastRegisteredToken = null;
  await pgApi.deactivateDeviceToken(tok).catch(() => undefined);
  // Also invalidate it on the phone, in case the server could not be told (expired session, offline).
  try {
    await resolveMessagingModule()?.().deleteToken?.();
  } catch {
    // Signing out must still complete.
  }
}
