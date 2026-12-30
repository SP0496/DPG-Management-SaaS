import Constants from 'expo-constants';
import { ApiResponse, AuthSessionData } from '../types/domain';

export class ApiClientError extends Error {
  readonly status: number;
  readonly fieldErrors?: Record<string, string>;

  constructor(status: number, message: string, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

interface TokenStoreHooks {
  getAccessToken: () => string | null;
  getRefreshToken: () => string | null;
  onTokensRefreshed: (session: AuthSessionData) => Promise<void> | void;
  onUnauthorizedPermanent: () => Promise<void> | void;
}

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8080/api/v1';
export const DEFAULT_REQUEST_TIMEOUT_MS = 8000;
export const STARTUP_AUTH_TIMEOUT_MS = 5000;

export function resolveApiBaseUrl(): string {
  const fromEnv =
    typeof process !== 'undefined' ? process.env.EXPO_PUBLIC_API_BASE_URL?.trim() : undefined;
  const fromConfig =
    (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined) ?? undefined;
  return (fromEnv || fromConfig || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
}

let tokenHooks: TokenStoreHooks | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function registerApiAuthHooks(hooks: TokenStoreHooks | null): void {
  pendingReads.clear();
  tokenHooks = hooks;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = DEFAULT_REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(
        new ApiClientError(
          0,
          'Request timed out while reaching the GrihaSutra server. Please try again.'
        )
      );
    }, Math.max(1, timeoutMs));
  });

  try {
    return await Promise.race([
      fetch(url, {
        ...init,
        signal: controller.signal,
      }),
      timeoutPromise,
    ]);
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
      throw new ApiClientError(
        0,
        'Request timed out while reaching the GrihaSutra server. Please try again.'
      );
    }
    throw new ApiClientError(0, 'Cannot connect to GrihaSutra. Check your network and that the server is running.');
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

async function performTokenRefresh(
  timeoutMs: number = DEFAULT_REQUEST_TIMEOUT_MS
): Promise<string | null> {
  if (!tokenHooks) return null;
  const refreshToken = tokenHooks.getRefreshToken();
  if (!refreshToken) return null;

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${resolveApiBaseUrl()}/auth/refresh`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ refreshToken }),
          },
          timeoutMs
        );
        if (!res.ok) {
          await tokenHooks?.onUnauthorizedPermanent();
          return null;
        }
        const json = (await res.json()) as ApiResponse<AuthSessionData>;
        if (!json?.success || !json.data?.accessToken) {
          await tokenHooks?.onUnauthorizedPermanent();
          return null;
        }
        await tokenHooks?.onTokensRefreshed(json.data);
        return json.data.accessToken;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  skipAuth?: boolean;
  retryOnUnauthorized?: boolean;
  timeoutMs?: number;
}

const pendingReads = new Map<string, Promise<unknown>>();

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (options.method && options.method !== 'GET') {
    // Reads started before or during a write must not satisfy its follow-up refresh.
    pendingReads.clear();
    try {
      return await sendRequest<T>(path, options);
    } finally {
      pendingReads.clear();
    }
  }
  const token = tokenHooks?.getAccessToken();
  if (!token || options.skipAuth || options.body !== undefined || path.startsWith('/auth/')) {
    return sendRequest<T>(path, options);
  }
  const key = JSON.stringify([resolveApiBaseUrl(), token, path,
    options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS, options.retryOnUnauthorized ?? true]);
  const pending = pendingReads.get(key);
  if (pending) return pending as Promise<T>;

  const request = sendRequest<T>(path, options);
  pendingReads.set(key, request);
  try {
    return await request;
  } finally {
    if (pendingReads.get(key) === request) pendingReads.delete(key);
  }
}

const UNSAFE_ERROR_FIELD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function extractFieldErrors(
  parsed: Record<string, unknown> | null
): Record<string, string> | undefined {
  if (!parsed) return undefined;

  if (Array.isArray(parsed.errors)) {
    const mapped: Record<string, string> = {};
    for (const entry of parsed.errors) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const candidate = entry as Record<string, unknown>;
      if (typeof candidate.field !== 'string' || typeof candidate.message !== 'string') continue;
      const field = candidate.field.trim();
      const message = candidate.message.trim();
      if (!field || !message || UNSAFE_ERROR_FIELD_KEYS.has(field)) continue;
      if (!Object.prototype.hasOwnProperty.call(mapped, field)) {
        mapped[field] = message;
      }
    }
    if (Object.keys(mapped).length > 0) return mapped;
  }

  if (
    parsed.fieldErrors &&
    typeof parsed.fieldErrors === 'object' &&
    !Array.isArray(parsed.fieldErrors)
  ) {
    const fallback: Record<string, string> = {};
    const rawFieldErrors = parsed.fieldErrors as Record<string, unknown>;
    for (const key of Object.keys(rawFieldErrors)) {
      const field = key.trim();
      const value = rawFieldErrors[key];
      if (!field || UNSAFE_ERROR_FIELD_KEYS.has(field) || typeof value !== 'string') continue;
      const message = value.trim();
      if (message && !Object.prototype.hasOwnProperty.call(fallback, field)) {
        fallback[field] = message;
      }
    }
    return Object.keys(fallback).length > 0 ? fallback : undefined;
  }

  return undefined;
}

async function sendRequest<T>(path: string, options: RequestOptions): Promise<T> {
  const {
    method = 'GET',
    body,
    skipAuth = false,
    retryOnUnauthorized = true,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  } = options;
  const url = `${resolveApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (!skipAuth) {
    const accessToken = tokenHooks?.getAccessToken();
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
  }

  const response = await fetchWithTimeout(
    url,
    {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
    timeoutMs
  );

  if (response.status === 401 && !skipAuth && retryOnUnauthorized) {
    const refreshedAccess = await performTokenRefresh(timeoutMs);
    if (refreshedAccess) {
      return apiRequest<T>(path, {
        method,
        body,
        skipAuth: false,
        retryOnUnauthorized: false,
        timeoutMs,
      });
    }
  }

  if (path.startsWith('/auth/') && response.status >= 500) {
    throw new ApiClientError(response.status, `GrihaSutra server error (HTTP ${response.status}). Please try again later.`);
  }
  const rawText = await response.text();
  let parsed: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const message =
      (typeof parsed?.message === 'string' && parsed.message) ||
      `Request failed (HTTP ${response.status}). Please try again.`;
    const fieldErrors = extractFieldErrors(parsed);
    throw new ApiClientError(response.status, message, fieldErrors);
  }

  if (!parsed) {
    if (path.startsWith('/auth/otp/')) {
      throw new ApiClientError(response.status, 'Unexpected response from GrihaSutra. Check the API address.');
    }
    return undefined as T;
  }

  if (Object.prototype.hasOwnProperty.call(parsed, 'data')) {
    return (parsed as unknown as ApiResponse<T>).data;
  }
  return parsed as unknown as T;
}

export async function apiTextRequest(
  path: string,
  options: { retryOnUnauthorized?: boolean; accept?: string; timeoutMs?: number } = {}
): Promise<string> {
  const {
    retryOnUnauthorized = true,
    accept = 'text/html',
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  } = options;
  const url = `${resolveApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = { Accept: accept };
  const accessToken = tokenHooks?.getAccessToken();
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetchWithTimeout(url, { method: 'GET', headers }, timeoutMs);

  if (response.status === 401 && retryOnUnauthorized) {
    const refreshedAccess = await performTokenRefresh(timeoutMs);
    if (refreshedAccess) {
      return apiTextRequest(path, { retryOnUnauthorized: false, accept, timeoutMs });
    }
  }

  const rawText = await response.text();
  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      message =
        (parsed?.message as string | undefined) ||
        (parsed?.error as string | undefined) ||
        message;
    } catch {
      // Keep status error message
    }
    throw new ApiClientError(response.status, message);
  }
  return rawText;
}

export async function apiBlobRequest(
  path: string,
  options: { retryOnUnauthorized?: boolean; accept?: string; timeoutMs?: number } = {}
): Promise<{ arrayBuffer: ArrayBuffer; contentType: string; filename: string }> {
  const {
    retryOnUnauthorized = true,
    accept = 'application/pdf',
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  } = options;
  const url = `${resolveApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = { Accept: accept };
  const accessToken = tokenHooks?.getAccessToken();
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetchWithTimeout(url, { method: 'GET', headers }, timeoutMs);

  if (response.status === 401 && retryOnUnauthorized) {
    const refreshedAccess = await performTokenRefresh(timeoutMs);
    if (refreshedAccess) {
      return apiBlobRequest(path, { retryOnUnauthorized: false, accept, timeoutMs });
    }
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const parsed = (await response.json()) as Record<string, unknown>;
      message =
        (parsed?.message as string | undefined) ||
        (parsed?.error as string | undefined) ||
        message;
    } catch {
      // Keep status message
    }
    throw new ApiClientError(response.status, message);
  }

  const disposition = response.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] ?? 'document.pdf';
  const arrayBuffer = await response.arrayBuffer();
  return {
    arrayBuffer,
    contentType: response.headers.get('content-type') ?? accept,
    filename,
  };
}

export function getAuthorizedApiUrl(path: string): { url: string; token: string | null } {
  return {
    url: `${resolveApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`,
    token: tokenHooks?.getAccessToken() ?? null,
  };
}

export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>
): string {
  const entries = Object.entries(params).filter(
    ([, value]) => value !== undefined && value !== null && String(value) !== ''
  );
  if (entries.length === 0) return '';
  return (
    '?' +
    entries
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&')
  );
}
