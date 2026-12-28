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

const DEFAULT_API_BASE_URL = 'http://10.0.2.2:8080/api/v1';
export const DEFAULT_REQUEST_TIMEOUT_MS = 8000;
export const STARTUP_AUTH_TIMEOUT_MS = 5000;

export function resolveApiBaseUrl(): string {
  const fromEnv =
    typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_BASE_URL
      ? process.env.EXPO_PUBLIC_API_BASE_URL
      : undefined;
  const fromConfig =
    (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined) ?? undefined;
  return (fromEnv || fromConfig || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
}

let tokenHooks: TokenStoreHooks | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function registerApiAuthHooks(hooks: TokenStoreHooks | null): void {
  invalidatePendingReads();
  tokenHooks = hooks;
}

async function withDeadline<T>(
  run: () => Promise<T>,
  controller: AbortController,
  timeoutMs: number,
  signal?: AbortSignal | null
): Promise<T> {
  const cancelled = () => new ApiClientError(0, 'Request cancelled.');
  if (signal?.aborted) {
    controller.abort();
    throw cancelled();
  }

  let cancel!: () => void;
  let timer!: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    cancel = () => {
      reject(cancelled());
      controller.abort();
    };
    signal?.addEventListener('abort', cancel);
    timer = setTimeout(() => {
      reject(new ApiClientError(0, 'Request timed out while reaching the GrihaSutra server. Please try again.'));
      controller.abort();
    }, Math.max(1, timeoutMs));
  });

  try {
    // Some transports ignore abort during body reads. Settle every subscriber anyway.
    return await Promise.race([run(), deadline]);
  } catch (error) {
    if (error instanceof ApiClientError) throw error;
    if (error instanceof Error && error.name === 'AbortError') throw cancelled();
    throw new ApiClientError(0, 'Unable to reach GrihaSutra server. Verify your connection.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

function fetchWithTimeout(
  url: string, init: RequestInit, timeoutMs: number, controller = new AbortController()
): Promise<Response> {
  return withDeadline(() => fetch(url, { ...init, signal: controller.signal }), controller, timeoutMs, init.signal);
}

async function performTokenRefresh(
  timeoutMs: number = DEFAULT_REQUEST_TIMEOUT_MS
): Promise<string | null> {
  invalidatePendingReads();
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
  signal?: AbortSignal;
  retryOnUnauthorized?: boolean;
  timeoutMs?: number;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (options.method && options.method !== 'GET') {
    invalidatePendingReads();
    try {
      return await sendRequest<T>(path, options);
    } finally {
      invalidatePendingReads();
    }
  }
  // A caller-owned cancellation must never abort another reader's transport.
  if (options.signal || options.skipAuth || options.body !== undefined || options.retryOnUnauthorized === false ||
      !sharedRoutes.has(path.split('?')[0]) || refreshInFlight) {
    return sendRequest<T>(path, options);
  }
  const token = tokenHooks?.getAccessToken();
  if (token !== readToken) invalidatePendingReads();
  if (!token) return sendRequest<T>(path, options);

  const key = JSON.stringify([resolveApiBaseUrl(), path, options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS]);
  const current = pendingReads.get(key);
  if (current) return current as Promise<T>;

  readToken = token;
  const request = sendRequest<T>(path, options);
  pendingReads.set(key, request);
  try {
    return await request;
  } finally {
    if (pendingReads.get(key) === request) pendingReads.delete(key);
    if (!pendingReads.size) readToken = undefined;
  }
}

const sharedRoutes = new Set(['/rooms', '/rooms/search', '/rooms/beds', '/properties', '/properties/search', '/residents/search']);
const pendingReads = new Map<string, Promise<unknown>>();
let readToken: string | undefined;

export function invalidatePendingReads(): void {
  pendingReads.clear();
  readToken = undefined;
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

  const init = {
    method,
    headers,
    signal: options.signal,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };
  const catalogueRead = method === 'GET' && sharedRoutes.has(path.split('?')[0]);
  const controller = new AbortController();
  const started = Date.now();
  const response = await fetchWithTimeout(url, init, timeoutMs, controller);

  if (response.status === 401 && !skipAuth && retryOnUnauthorized) {
    const refreshedAccess = await performTokenRefresh(timeoutMs);
    if (refreshedAccess) {
      return apiRequest<T>(path, {
        method,
        body,
        skipAuth: false,
        retryOnUnauthorized: false,
        signal: options.signal,
        timeoutMs,
      });
    }
  }

  // Keep the original transport and remaining budget across headers and body.
  // A successful 401 refresh above starts a new attempt with its own deadline.
  const rawText = catalogueRead
    ? await withDeadline(() => response.text(), controller, timeoutMs - (Date.now() - started), options.signal)
    : await response.text();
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
      (parsed?.message as string | undefined) ||
      (parsed?.error as string | undefined) ||
      `Request failed with status ${response.status}`;
    const fieldErrors = parsed?.fieldErrors as Record<string, string> | undefined;
    throw new ApiClientError(response.status, message, fieldErrors);
  }

  if (!parsed) {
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
