export interface ReleaseApiUrlValidationResult {
  valid: boolean;
  value?: string;
  reason?: string;
}

// Re-export the shared CommonJS implementation so @expo/config, Metro,
// Jest, and TypeScript consumers share a single source of truth.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const releaseApiUrlCjs = require('./releaseApiUrl.cjs') as {
  validateReleaseApiUrl: (rawUrl: string | undefined) => ReleaseApiUrlValidationResult;
  assertValidReleaseApiUrl: (rawUrl: string | undefined) => string;
};

export function validateReleaseApiUrl(
  rawUrl: string | undefined
): ReleaseApiUrlValidationResult {
  return releaseApiUrlCjs.validateReleaseApiUrl(rawUrl);
}

export function assertValidReleaseApiUrl(rawUrl: string | undefined): string {
  return releaseApiUrlCjs.assertValidReleaseApiUrl(rawUrl);
}
