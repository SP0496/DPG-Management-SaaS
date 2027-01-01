import { apiRequest, STARTUP_AUTH_TIMEOUT_MS } from './apiClient';
import { AuthSessionData, AuthUser, OtpRequestData } from '../types/domain';

export function verifyInvitation(phone: string, inviteCode: string) {
  return apiRequest<{ status: 'VERIFIED'; expiresAt: string }>('/auth/invitations/verify', {
    method: 'POST', skipAuth: true, body: { phone, inviteCode },
  });
}

export async function requestBackendOtp(params: {
  phone: string;
  fullName?: string;
  inviteCode?: string;
}): Promise<OtpRequestData> {
  return apiRequest<OtpRequestData>('/auth/otp/request', {
    method: 'POST',
    skipAuth: true,
    body: {
      phone: params.phone,
      ...(params.fullName?.trim() ? { fullName: params.fullName.trim() } : {}),
    },
  });
}

export async function verifyBackendOtpWithServer(params: {
  phone: string;
  otp: string;
  challengeId?: string;
  fullName?: string;
  registrationEmail?: string;
  inviteCode?: string;
}): Promise<AuthSessionData> {
  return apiRequest<AuthSessionData>('/auth/otp/verify', {
    method: 'POST',
    skipAuth: true,
    body: {
      phone: params.phone,
      otp: params.otp,
      ...(params.challengeId?.trim() ? { challengeId: params.challengeId.trim() } : {}),
      ...(params.registrationEmail ? { registrationEmail: params.registrationEmail } : {}),
      ...(params.fullName?.trim() ? { fullName: params.fullName.trim() } : {}),
      ...(params.inviteCode?.trim() ? { inviteCode: params.inviteCode.trim() } : {}),
    },
  });
}

export async function verifyFirebaseTokenWithBackend(params: {
  firebaseIdToken: string;
  fullName?: string;
  registrationEmail?: string;
  inviteCode?: string;
}): Promise<AuthSessionData> {
  return apiRequest<AuthSessionData>('/auth/firebase/verify', {
    method: 'POST',
    skipAuth: true,
    body: {
      firebaseIdToken: params.firebaseIdToken,
      ...(params.registrationEmail ? { registrationEmail: params.registrationEmail } : {}),
      ...(params.fullName?.trim() ? { fullName: params.fullName.trim() } : {}),
      ...(params.inviteCode?.trim() ? { inviteCode: params.inviteCode.trim() } : {}),
    },
  });
}

export async function fetchCurrentBackendUser(
  timeoutMs: number = STARTUP_AUTH_TIMEOUT_MS
): Promise<AuthUser> {
  return apiRequest<AuthUser>('/auth/me', { timeoutMs });
}

export async function updateMyAccountName(fullName: string): Promise<AuthUser> {
  return apiRequest<AuthUser>('/users/me', {
    method: 'PATCH',
    body: { fullName: fullName.trim() },
  });
}

export async function deleteMyAccount(reason?: string): Promise<void> {
  const trimmed = reason?.trim();
  await apiRequest<void>('/users/me', {
    method: 'DELETE',
    ...(trimmed ? { body: { reason: trimmed.slice(0, 250) } } : {}),
  });
}

export async function logoutBackendSession(refreshToken: string | null): Promise<void> {
  if (!refreshToken) return;
  try {
    await apiRequest<void>('/auth/logout', {
      method: 'POST',
      skipAuth: false,
      retryOnUnauthorized: false,
      body: { refreshToken },
    });
  } catch {
    // Local token clearing proceeds even if server session is already revoked
  }
}
