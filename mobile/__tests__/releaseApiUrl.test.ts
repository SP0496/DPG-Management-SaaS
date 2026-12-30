import fs from 'fs';
import path from 'path';
import appConfigFactory from '../app.config';
import {
  assertValidReleaseApiUrl,
  validateReleaseApiUrl,
} from '../src/config/releaseApiUrl';

describe('releaseApiUrl validation helper', () => {
  const validUrls = [
    'https://api.grihasutra.com/api/v1',
    'https://api.grihasutra.com:8443/api/v1',
    'https://localhost.example.com/api/v1',
    'https://api.example.com/v1/127.0.0.1',
    '  https://api.grihasutra.com/api/v1  ',
  ];

  it.each(validUrls)('accepts valid HTTPS non-loopback URL: %s', (url) => {
    const result = validateReleaseApiUrl(url);
    expect(result.valid).toBe(true);
    expect(result.value).toBe(url.trim());
    expect(result.reason).toBeUndefined();
    expect(assertValidReleaseApiUrl(url)).toBe(url.trim());
  });

  const invalidCases: Array<[string, string | undefined]> = [
    ['undefined', undefined],
    ['empty string', ''],
    ['whitespace only', '   '],
    ['malformed URL', 'not-a-url'],
    ['http scheme', 'http://api.grihasutra.com/api/v1'],
    ['ftp scheme', 'ftp://api.grihasutra.com/api/v1'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['embedded username and password', 'https://user:pass@api.grihasutra.com/api/v1'],
    ['embedded username only', 'https://user@api.grihasutra.com/api/v1'],
    ['localhost', 'https://localhost/api/v1'],
    ['localhost with port', 'https://localhost:8080/api/v1'],
    ['localhost trailing dot', 'https://localhost./api/v1'],
    ['subdomain of localhost', 'https://sub.localhost/api/v1'],
    ['subdomain of localhost trailing dot', 'https://api.sub.localhost./api/v1'],
    ['127.0.0.1', 'https://127.0.0.1:8080/api/v1'],
    ['127.0.0.5', 'https://127.0.0.5/api/v1'],
    ['127.255.255.254', 'https://127.255.255.254/api/v1'],
    ['127.0.0.1 trailing dot', 'https://127.0.0.1./api/v1'],
    ['10.0.2.2 Android emulator host', 'https://10.0.2.2:8080/api/v1'],
    ['0.0.0.0 unspecified IPv4', 'https://0.0.0.0:8080/api/v1'],
    ['IPv6 unspecified ::', 'https://[::]/api/v1'],
    ['IPv6 unspecified expanded', 'https://[0:0:0:0:0:0:0:0]/api/v1'],
    ['IPv6 loopback ::1', 'https://[::1]:8080/api/v1'],
    ['IPv6 loopback expanded', 'https://[0:0:0:0:0:0:0:1]/api/v1'],
    ['IPv4-mapped IPv6 loopback dotted', 'https://[::ffff:127.0.0.1]:8080/api/v1'],
    ['IPv4-mapped IPv6 loopback 127.10.20.30', 'https://[::ffff:127.10.20.30]/api/v1'],
    ['IPv4-mapped IPv6 loopback hex', 'https://[::ffff:7f00:1]:8080/api/v1'],
    ['IPv4-mapped IPv6 loopback hex range', 'https://[::ffff:7fff:ffff]/api/v1'],
  ];

  it.each(invalidCases)('rejects invalid URL (%s): %s', (_label, url) => {
    const result = validateReleaseApiUrl(url);
    expect(result.valid).toBe(false);
    expect(result.reason).toBeTruthy();
    expect(() => assertValidReleaseApiUrl(url)).toThrow();
  });
});

describe('app.config.ts EAS production API URL guardrail', () => {
  const originalProfile = process.env.EAS_BUILD_PROFILE;
  const originalApiUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

  const makeContext = (apiBaseUrl?: string) =>
    ({
      config: {
        name: 'GrihaSutra',
        slug: 'pg-management-mobile',
        ...(apiBaseUrl !== undefined ? { extra: { apiBaseUrl } } : {}),
      },
      projectRoot: process.cwd(),
      staticConfigPath: null,
      packageJsonPath: null,
    }) as never;

  afterEach(() => {
    if (originalProfile === undefined) {
      delete process.env.EAS_BUILD_PROFILE;
    } else {
      process.env.EAS_BUILD_PROFILE = originalProfile;
    }
    if (originalApiUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BASE_URL = originalApiUrl;
    }
  });

  it('passes in production profile with a valid HTTPS API URL', () => {
    process.env.EAS_BUILD_PROFILE = 'production';
    process.env.EXPO_PUBLIC_API_BASE_URL = '  https://api.grihasutra.com/api/v1  ';

    const resolved = appConfigFactory(makeContext());
    expect(resolved.extra?.apiBaseUrl).toBe('https://api.grihasutra.com/api/v1');
  });

  it('handles case-insensitive production profile name', () => {
    process.env.EAS_BUILD_PROFILE = '  PRODUCTION ';
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://api.grihasutra.com/api/v1';

    const resolved = appConfigFactory(makeContext());
    expect(resolved.extra?.apiBaseUrl).toBe('https://api.grihasutra.com/api/v1');
  });

  it('throws in production profile when EXPO_PUBLIC_API_BASE_URL is missing', () => {
    process.env.EAS_BUILD_PROFILE = 'production';
    delete process.env.EXPO_PUBLIC_API_BASE_URL;

    expect(() => appConfigFactory(makeContext())).toThrow();
  });

  it('throws in production profile when EXPO_PUBLIC_API_BASE_URL is HTTP', () => {
    process.env.EAS_BUILD_PROFILE = 'production';
    process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.grihasutra.com/api/v1';

    expect(() => appConfigFactory(makeContext())).toThrow();
  });

  it('throws in production profile when EXPO_PUBLIC_API_BASE_URL is loopback', () => {
    process.env.EAS_BUILD_PROFILE = 'production';
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://127.0.0.1:8080/api/v1';

    expect(() => appConfigFactory(makeContext())).toThrow();
  });

  it('throws in production profile when config.extra.apiBaseUrl fallback is invalid', () => {
    process.env.EAS_BUILD_PROFILE = 'production';
    delete process.env.EXPO_PUBLIC_API_BASE_URL;

    expect(() => appConfigFactory(makeContext('https://[::ffff:127.0.0.1]/api/v1'))).toThrow();
  });

  it('allows unset or local HTTP URL when EAS_BUILD_PROFILE is unset', () => {
    delete process.env.EAS_BUILD_PROFILE;
    delete process.env.EXPO_PUBLIC_API_BASE_URL;

    expect(() => appConfigFactory(makeContext())).not.toThrow();

    process.env.EXPO_PUBLIC_API_BASE_URL = 'http://10.0.2.2:8080/api/v1';
    const resolved = appConfigFactory(makeContext());
    expect(resolved.extra?.apiBaseUrl).toBe('http://10.0.2.2:8080/api/v1');
  });

  it('allows unset or local HTTP URL when EAS_BUILD_PROFILE is preview', () => {
    process.env.EAS_BUILD_PROFILE = 'preview';
    process.env.EXPO_PUBLIC_API_BASE_URL = 'http://localhost:8080/api/v1';

    const resolved = appConfigFactory(makeContext());
    expect(resolved.extra?.apiBaseUrl).toBe('http://localhost:8080/api/v1');
  });
});

describe('build.gradle verifyReleaseSecurityConfig static guardrails', () => {
  const buildGradlePath = path.resolve(__dirname, '../android/app/build.gradle');
  const buildGradle = fs.readFileSync(buildGradlePath, 'utf8');

  // Note: Groovy task logic is statically asserted here in Jest on Windows and
  // executed end-to-end by Phase 5 Linux CI / EAS preReleaseBuild (REL-02).
  it('parses EXPO_PUBLIC_API_BASE_URL with java.net.URI instead of substring matching', () => {
    expect(buildGradle).toContain('import java.net.URI');
    expect(buildGradle).toContain('import java.net.URISyntaxException');
    expect(buildGradle).toContain('new URI(rawApiUrl)');
    expect(buildGradle).toContain("parsedUri.scheme.equalsIgnoreCase('https')");
    expect(buildGradle).toContain('parsedUri.rawUserInfo != null');
    expect(buildGradle).not.toContain("lowerUrl.contains('localhost')");
    expect(buildGradle).not.toContain("lowerUrl.contains('127.0.0.1')");
    expect(buildGradle).not.toContain("lowerUrl.contains('10.0.2.2')");
    expect(buildGradle).not.toContain("lowerUrl.contains('[::1]')");
  });

  it('rejects loopback, unspecified, and IPv4-mapped IPv6 loopback hosts on normalizedHost', () => {
    expect(buildGradle).toContain("normalizedHost == 'localhost'");
    expect(buildGradle).toContain("normalizedHost.endsWith('.localhost')");
    expect(buildGradle).toContain("normalizedHost == '10.0.2.2'");
    expect(buildGradle).toContain("normalizedHost == '0.0.0.0'");
    expect(buildGradle).toContain("normalizedHost == '::'");
    expect(buildGradle).toContain("normalizedHost == '::1'");
    expect(buildGradle).toContain("normalizedHost == '0:0:0:0:0:0:0:0'");
    expect(buildGradle).toContain("normalizedHost == '0:0:0:0:0:0:0:1'");
    expect(buildGradle).toContain('ipv4LoopbackPattern');
    expect(buildGradle).toContain('ipv4MappedIpv6LoopbackDottedPattern');
    expect(buildGradle).toContain('ipv4MappedIpv6LoopbackHexPattern');
    expect(buildGradle).toContain('7f[0-9a-f]{2}:[0-9a-f]{1,4}');
  });

  it('keeps preReleaseBuild dependency and all four GS_UPLOAD_* keystore checks intact', () => {
    expect(buildGradle).toContain("tasks.register('verifyReleaseSecurityConfig')");
    expect(buildGradle).toContain("dependsOn 'verifyReleaseSecurityConfig'");
    expect(buildGradle).toContain('GS_UPLOAD_STORE_FILE');
    expect(buildGradle).toContain('GS_UPLOAD_STORE_PASSWORD');
    expect(buildGradle).toContain('GS_UPLOAD_KEY_ALIAS');
    expect(buildGradle).toContain('GS_UPLOAD_KEY_PASSWORD');
  });
});

describe('AndroidManifest.xml hardening guardrails', () => {
  const manifestPath = path.resolve(
    __dirname,
    '../android/app/src/main/AndroidManifest.xml'
  );
  const manifestXml = fs.readFileSync(manifestPath, 'utf8');
  const applicationTagMatch = manifestXml.match(/<application\b[^>]*>/);

  it('keeps android:usesCleartextTraffic="false" and android:allowBackup="false" on <application>', () => {
    expect(applicationTagMatch).not.toBeNull();
    const applicationTag = applicationTagMatch![0];

    expect(applicationTag).toMatch(/\bandroid:usesCleartextTraffic="false"/);
    expect(applicationTag).not.toMatch(/\bandroid:usesCleartextTraffic="true"/);
    expect(applicationTag).toMatch(/\bandroid:allowBackup="false"/);
    expect(applicationTag).not.toMatch(/\bandroid:allowBackup="true"/);
  });
});
