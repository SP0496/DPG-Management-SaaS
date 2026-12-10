import Constants from 'expo-constants';

export type AuthProviderType = 'backend' | 'firebase';

function normalizeProvider(value: unknown): AuthProviderType | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'firebase') {
    return 'firebase';
  }
  if (normalized === 'backend') {
    return 'backend';
  }
  return undefined;
}

/**
 * Resolves the active authentication provider mode based on build-time feature flag.
 * Default is 'backend' (StayLedger backend-managed phone OTP).
 * Set EXPO_PUBLIC_AUTH_PROVIDER=firebase at build/bundle time to fall back to Firebase Phone Auth.
 */
export function getAuthProviderType(): AuthProviderType {
  // 1. Static dot-access enables Expo Babel inline substitution in Android/iOS bundles
  const staticEnv =
    typeof process !== 'undefined' ? normalizeProvider(process.env.EXPO_PUBLIC_AUTH_PROVIDER) : undefined;
  if (staticEnv) {
    return staticEnv;
  }

  // 2. Manifest extra config populated by mobile/app.config.ts
  const extraProvider = normalizeProvider(Constants?.expoConfig?.extra?.authProvider);
  if (extraProvider) {
    return extraProvider;
  }

  // 3. Dynamic runtime fallback (used when Jest overrides process.env after module import)
  const dynamicEnv =
    typeof process !== 'undefined' && process.env
      ? normalizeProvider((process.env as Record<string, string | undefined>)['EXPO_PUBLIC_AUTH_PROVIDER'])
      : undefined;
  if (dynamicEnv) {
    return dynamicEnv;
  }

  return 'backend';
}

export function isBackendOtpAuthEnabled(): boolean {
  return getAuthProviderType() === 'backend';
}
