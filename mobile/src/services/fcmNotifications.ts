import { Platform } from 'react-native';
import { ApiClientError } from '../api/apiClient';
import { pgApi } from '../api/pgApi';

type MessagingModule = () => {
  requestPermission?: () => Promise<number>;
  getToken?: () => Promise<string>;
  onMessage?: (cb: (remoteMessage: { data?: Record<string, string> }) => void) => () => void;
  onTokenRefresh?: (cb: (token: string) => void) => () => void;
};

let lastRegisteredToken: string | null = null;
let lastSyncedUserTokenKey: string | null = null;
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

async function registerTokenSafely(token: string, userId?: string): Promise<void> {
  const userTokenKey = `${userId ?? 'anon'}:${token}`;
  if (lastSyncedUserTokenKey === userTokenKey) {
    return;
  }
  try {
    await pgApi.registerDeviceToken({
      token,
      platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
    });
    lastSyncedUserTokenKey = userTokenKey;
  } catch (error) {
    // Switching accounts on one device or concurrent registration can hit unique token constraint
    if (error instanceof ApiClientError && error.status === 409) {
      lastSyncedUserTokenKey = userTokenKey;
      return;
    }
    throw error;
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

  syncInFlight = (async () => {
    try {
      const messaging = messagingFactory();
      await messaging.requestPermission?.();
      const token = await messaging.getToken?.();
      if (!token) return null;
      lastRegisteredToken = token;
      await registerTokenSafely(token, userId);
      return token;
    } catch {
      return null;
    } finally {
      syncInFlight = null;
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
    const unsubToken = messaging.onTokenRefresh?.((newToken: string) => {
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

export async function unregisterFcmDeviceToken(): Promise<void> {
  lastSyncedUserTokenKey = null;
  if (!lastRegisteredToken) return;
  const tok = lastRegisteredToken;
  lastRegisteredToken = null;
  await pgApi.deactivateDeviceToken(tok).catch(() => undefined);
}
