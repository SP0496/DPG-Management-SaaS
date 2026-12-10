import Constants from 'expo-constants';
import appConfigFactory from '../app.config';
import { getAuthProviderType, isBackendOtpAuthEnabled } from '../src/config/authConfig';

describe('Authentication Feature Flag Configuration (authConfig & app.config)', () => {
  const originalEnv = process.env.EXPO_PUBLIC_AUTH_PROVIDER;
  const originalExtra = Constants.expoConfig?.extra ? { ...Constants.expoConfig.extra } : {};

  afterEach(() => {
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = originalEnv;
    if (Constants.expoConfig) {
      Constants.expoConfig.extra = { ...originalExtra };
    }
  });

  it('defaults safely to backend mode when no flag or manifest extra is set', () => {
    delete process.env.EXPO_PUBLIC_AUTH_PROVIDER;
    if (Constants.expoConfig?.extra) {
      delete Constants.expoConfig.extra.authProvider;
    }

    expect(getAuthProviderType()).toBe('backend');
    expect(isBackendOtpAuthEnabled()).toBe(true);
  });

  it('selects firebase fallback mode when configured in Expo manifest extra (app.config.ts)', () => {
    delete process.env.EXPO_PUBLIC_AUTH_PROVIDER;
    if (Constants.expoConfig?.extra) {
      Constants.expoConfig.extra.authProvider = 'firebase';
    }

    expect(getAuthProviderType()).toBe('firebase');
    expect(isBackendOtpAuthEnabled()).toBe(false);
  });

  it('selects backend mode when Expo manifest extra is backend', () => {
    delete process.env.EXPO_PUBLIC_AUTH_PROVIDER;
    if (Constants.expoConfig?.extra) {
      Constants.expoConfig.extra.authProvider = 'backend';
    }

    expect(getAuthProviderType()).toBe('backend');
    expect(isBackendOtpAuthEnabled()).toBe(true);
  });

  it('embeds EXPO_PUBLIC_AUTH_PROVIDER into Expo extra config and excludes SMS provider secrets', () => {
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = 'firebase';
    const firebaseBuildConfig = appConfigFactory({
      config: { name: 'PG Management', slug: 'pg-management-mobile' },
      projectRoot: process.cwd(),
      staticConfigPath: null,
      packageJsonPath: null,
    } as never);

    expect(firebaseBuildConfig.extra?.authProvider).toBe('firebase');
    expect(JSON.stringify(firebaseBuildConfig)).not.toContain('TWOFACTOR');
    expect(JSON.stringify(firebaseBuildConfig)).not.toContain('OTP_HMAC_SECRET');

    process.env.EXPO_PUBLIC_AUTH_PROVIDER = 'backend';
    const backendBuildConfig = appConfigFactory({
      config: { name: 'PG Management', slug: 'pg-management-mobile' },
      projectRoot: process.cwd(),
      staticConfigPath: null,
      packageJsonPath: null,
    } as never);

    expect(backendBuildConfig.extra?.authProvider).toBe('backend');

    delete process.env.EXPO_PUBLIC_AUTH_PROVIDER;
    const defaultBuildConfig = appConfigFactory({
      config: { name: 'PG Management', slug: 'pg-management-mobile' },
      projectRoot: process.cwd(),
      staticConfigPath: null,
      packageJsonPath: null,
    } as never);

    expect(defaultBuildConfig.extra?.authProvider).toBe('backend');
  });
});
