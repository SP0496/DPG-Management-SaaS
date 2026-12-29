import { ExpoConfig, ConfigContext } from 'expo/config';
import fs from 'fs';
import path from 'path';

export default ({ config }: ConfigContext): ExpoConfig => {
  // Support both local development and EAS cloud builds.
  const localGoogleServicesPath = path.resolve(
    __dirname,
    'google-services.json'
  );

  const googleServicesPath =
    process.env.GOOGLE_SERVICES_JSON || localGoogleServicesPath;

  const hasGoogleServices = fs.existsSync(googleServicesPath);

  const plugins = Array.isArray(config.plugins) ? [...config.plugins] : [];

  if (
    hasGoogleServices &&
    !plugins.includes('@react-native-firebase/app')
  ) {
    plugins.push('@react-native-firebase/app');
  }

  const runtimeEnv: Record<string, string | undefined> =
    typeof process !== 'undefined' ? process.env : {};

  const rawEnvAuthProvider = runtimeEnv['EXPO_PUBLIC_AUTH_PROVIDER'];

  const rawAuthProvider =
    typeof rawEnvAuthProvider === 'string'
      ? rawEnvAuthProvider.trim().toLowerCase()
      : '';

  const authProvider =
    rawAuthProvider === 'firebase' ? 'firebase' : 'backend';

  return {
    ...config,
    name: config.name ?? 'GrihaSutra',
    slug: config.slug ?? 'pg-management-mobile',
    plugins,

    android: {
      ...config.android,
      package: config.android?.package ?? 'com.pgmanagement.saas',
      ...(hasGoogleServices
        ? { googleServicesFile: googleServicesPath }
        : {}),
    },

    extra: {
      ...(config.extra ?? {}),
      apiBaseUrl:
        process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ||
        config.extra?.apiBaseUrl,
      authProvider,
      firebaseConfigured: hasGoogleServices,
    },
  };
};


