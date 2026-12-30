export interface ReleaseApiUrlValidationResult {
  valid: boolean;
  value?: string;
  reason?: string;
}

const IPV4_LOOPBACK_REGEX =
  /^127\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

const IPV6_UNSPECIFIED_REGEX = /^0{1,4}(:0{1,4}){7}$/;
const IPV6_LOOPBACK_REGEX = /^0{1,4}(:0{1,4}){6}:0{0,3}1$/;

const IPV4_MAPPED_IPV6_LOOPBACK_DOTTED_REGEX =
  /^(::ffff:|0{1,4}(:0{1,4}){4}:ffff:)127\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

const IPV4_MAPPED_IPV6_LOOPBACK_HEX_REGEX =
  /^(::ffff:|0{1,4}(:0{1,4}){4}:ffff:)7f[0-9a-f]{2}:[0-9a-f]{1,4}$/;

function normalizeHostname(rawHostname: string): string {
  const lower = rawHostname.toLowerCase();
  const unwrapped =
    lower.startsWith('[') && lower.endsWith(']')
      ? lower.slice(1, -1)
      : lower;
  return unwrapped.replace(/\.+$/, '');
}

function isDisallowedReleaseHost(normalizedHost: string): boolean {
  if (!normalizedHost) {
    return true;
  }

  if (
    normalizedHost === 'localhost' ||
    normalizedHost.endsWith('.localhost') ||
    normalizedHost === '10.0.2.2' ||
    normalizedHost === '0.0.0.0' ||
    normalizedHost === '::' ||
    normalizedHost === '::1' ||
    normalizedHost === '0:0:0:0:0:0:0:0' ||
    normalizedHost === '0:0:0:0:0:0:0:1'
  ) {
    return true;
  }

  return (
    IPV4_LOOPBACK_REGEX.test(normalizedHost) ||
    IPV6_UNSPECIFIED_REGEX.test(normalizedHost) ||
    IPV6_LOOPBACK_REGEX.test(normalizedHost) ||
    IPV4_MAPPED_IPV6_LOOPBACK_DOTTED_REGEX.test(normalizedHost) ||
    IPV4_MAPPED_IPV6_LOOPBACK_HEX_REGEX.test(normalizedHost)
  );
}

/**
 * Validates that a release API base URL uses exact HTTPS scheme, has no
 * embedded credentials, and targets a non-loopback, non-unspecified host.
 * Intentionally free of React Native imports so app.config.ts and Node/Jest
 * can evaluate it directly.
 */
export function validateReleaseApiUrl(
  rawUrl: string | undefined
): ReleaseApiUrlValidationResult {
  if (typeof rawUrl !== 'string') {
    return {
      valid: false,
      reason: 'EXPO_PUBLIC_API_BASE_URL is missing. Provide an HTTPS production API URL.',
    };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      reason: 'EXPO_PUBLIC_API_BASE_URL is empty. Provide an HTTPS production API URL.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      reason: `EXPO_PUBLIC_API_BASE_URL is not a valid URL: "${trimmed}".`,
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      reason: `EXPO_PUBLIC_API_BASE_URL must use https:// in release builds (received "${parsed.protocol}").`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: 'EXPO_PUBLIC_API_BASE_URL must not contain embedded credentials.',
    };
  }

  const normalizedHost = normalizeHostname(parsed.hostname);
  if (!normalizedHost) {
    return {
      valid: false,
      reason: 'EXPO_PUBLIC_API_BASE_URL must specify a valid host.',
    };
  }

  if (isDisallowedReleaseHost(normalizedHost)) {
    return {
      valid: false,
      reason: `EXPO_PUBLIC_API_BASE_URL cannot point to a loopback or unspecified host ("${normalizedHost}") in release builds.`,
    };
  }

  return {
    valid: true,
    value: trimmed,
  };
}

export function assertValidReleaseApiUrl(rawUrl: string | undefined): string {
  const result = validateReleaseApiUrl(rawUrl);
  if (!result.valid || !result.value) {
    throw new Error(
      `Release build blocked: ${result.reason ?? 'Invalid EXPO_PUBLIC_API_BASE_URL.'}`
    );
  }
  return result.value;
}
