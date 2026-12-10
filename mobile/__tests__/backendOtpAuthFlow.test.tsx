import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import App from '../App';

function jsonFetchResponse(data: unknown, status = 200, customMessage?: string) {
  const isOk = status >= 200 && status < 300;
  const payload = {
    success: isOk,
    message: customMessage || (typeof data === 'string' ? data : isOk ? 'OK' : 'Request rejected'),
    data: typeof data === 'string' ? null : data,
  };
  return Promise.resolve({
    ok: isOk,
    status,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response);
}

const OWNER_USER = {
  id: 'owner-u1',
  email: null,
  phone: '+919800000001',
  fullName: 'Vikram Mehta',
  role: 'OWNER',
  active: true,
};

const RESIDENT_USER = {
  id: 'res-u1',
  email: null,
  phone: '+919811112222',
  fullName: 'Ananya Verma',
  role: 'RESIDENT',
  active: true,
};

const OWNER_DASHBOARD = {
  totalProperties: 2,
  totalRooms: 8,
  totalBeds: 20,
  occupiedBeds: 15,
  vacantBeds: 5,
  maintenanceBeds: 0,
  occupancyPercentage: 75,
  totalResidents: 15,
  activeBookings: 15,
  noticeGivenCount: 1,
  pendingKycCount: 2,
  openComplaintsCount: 1,
  inProgressComplaintsCount: 0,
  collectedThisMonth: 135000,
  pendingRentTotal: 18000,
  overdueRentTotal: 9000,
  overdueInvoicesCount: 1,
  pendingInvitationsCount: 1,
};

const OWNER_PROFILE = {
  id: 'op-1',
  userId: 'owner-u1',
  businessName: 'Mehta Residency Group',
  panNumber: null,
  gstNumber: null,
  merchantOnboardingStatus: 'NOT_STARTED',
  settlementAccountMasked: null,
  kycVerified: true,
};

const RESIDENT_ROOM = {
  bookingId: 'bk-1',
  propertyId: 'prop-1',
  propertyName: 'Emerald Girls PG',
  propertyAddress: 'Koramangala, Bengaluru',
  roomId: 'rm-1',
  roomNumber: '204',
  floorNumber: 2,
  roomType: 'DOUBLE',
  bedId: 'bd-1',
  bedNumber: '204-A',
  bookingStatus: 'ACTIVE',
  checkInDate: '2026-11-01',
  agreedMonthlyRent: 11000,
  securityDepositAmount: 20000,
};

const RESIDENT_DASHBOARD = {
  profile: {
    id: 'rp-1',
    userId: 'res-u1',
    ownerId: 'owner-u1',
    fullName: 'Ananya Verma',
    email: null,
    phone: '+919811112222',
    kycVerified: false,
  },
  assignedRoom: RESIDENT_ROOM,
  outstandingBalance: 0,
  overdueBalance: 0,
  overdueInvoicesCount: 0,
  pendingInvoicesCount: 0,
  nextDueAmount: 11000,
  openComplaintsCount: 0,
  resolvedComplaintsCount: 0,
  activeAnnouncementsCount: 0,
  recentAnnouncements: [],
};

describe('Backend-Managed Phone OTP Auth Flow', () => {
  const originalEnv = process.env.EXPO_PUBLIC_AUTH_PROVIDER;

  beforeAll(() => {
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = 'backend';
  });

  afterAll(() => {
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = originalEnv;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (SecureStore as unknown as { __resetStore: () => void }).__resetStore();
    globalThis.fetch = jest.fn();
  });

  it('requests OTP with challengeId, verifies via POST /auth/otp/verify without client role, navigates Owner tabs, and logs out cleanly', async () => {
    let otpRequested = false;
    let otpVerified = false;
    let logoutCalled = false;

    (globalThis.fetch as jest.Mock).mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/otp/request')) {
        otpRequested = true;
        const sentBody = JSON.parse(String(init?.body ?? '{}'));
        expect(sentBody.phone).toBe('+919800000001');
        return jsonFetchResponse({
          challengeId: 'challenge-owner-123',
          phone: '+919800000001',
          expiresInSeconds: 300,
          resendCooldownSeconds: 60,
        });
      }
      if (url.endsWith('/auth/otp/verify')) {
        otpVerified = true;
        const sentBody = JSON.parse(String(init?.body ?? '{}'));
        expect(sentBody.phone).toBe('+919800000001');
        expect(sentBody.otp).toBe('654321');
        expect(sentBody.challengeId).toBe('challenge-owner-123');
        expect(sentBody.role).toBeUndefined();
        return jsonFetchResponse({
          accessToken: 'jwt-access-owner',
          refreshToken: 'jwt-refresh-owner',
          tokenType: 'Bearer',
          expiresInMs: 900000,
          newUser: false,
          user: OWNER_USER,
        });
      }
      if (url.endsWith('/auth/logout')) {
        logoutCalled = true;
        const sentBody = JSON.parse(String(init?.body ?? '{}'));
        expect(sentBody.refreshToken).toBe('jwt-refresh-owner');
        const headers = init?.headers as Record<string, string> | undefined;
        expect(headers?.Authorization).toBe('Bearer jwt-access-owner');
        return jsonFetchResponse(null, 200, 'Logged out successfully');
      }
      if (url.endsWith('/owners/dashboard')) {
        return jsonFetchResponse(OWNER_DASHBOARD);
      }
      if (url.endsWith('/owners/me')) {
        return jsonFetchResponse(OWNER_PROFILE);
      }
      return jsonFetchResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    });

    const screen = render(<App />);

    const phoneInput = await screen.findByTestId('mobile-phone-input');
    fireEvent.changeText(phoneInput, '9800000001');
    fireEvent.press(screen.getByTestId('send-otp-button'));

    await waitFor(() => {
      expect(otpRequested).toBe(true);
    });

    const otpInput = await screen.findByTestId('otp-input');
    fireEvent.changeText(otpInput, '654321');
    fireEvent.press(screen.getByTestId('verify-otp-button'));

    await waitFor(() => {
      expect(otpVerified).toBe(true);
    });

    expect(await screen.findByText('Mehta Residency Group')).toBeTruthy();
    expect(screen.getByText('₹1,35,000')).toBeTruthy();
    // Neutralized login footer text check (not Firebase-only)
    expect(await SecureStore.getItemAsync('pg_management_verified_session_v1')).toContain('jwt-access-owner');

    // Navigate to Owner Profile tab and sign out
    fireEvent.press(screen.getByText('Profile'));
    const signOutBtn = await screen.findByText('Sign Out');
    fireEvent.press(signOutBtn);

    await waitFor(() => {
      expect(logoutCalled).toBe(true);
    });

    // Returns to login screen and wipes SecureStore session
    expect(await screen.findByTestId('mobile-phone-input')).toBeTruthy();
    expect(await SecureStore.getItemAsync('pg_management_verified_session_v1')).toBeNull();
  });

  it('surfaces backend OTP error, submits challengeId on retry, navigates Resident tabs, and renders neutral login footer', async () => {
    let verifyAttempt = 0;

    (globalThis.fetch as jest.Mock).mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/otp/request')) {
        return jsonFetchResponse({
          challengeId: 'challenge-res-456',
          phone: '+919811112222',
          expiresInSeconds: 300,
          resendCooldownSeconds: 60,
        });
      }
      if (url.endsWith('/auth/otp/verify')) {
        verifyAttempt += 1;
        const sentBody = JSON.parse(String(init?.body ?? '{}'));
        expect(sentBody.challengeId).toBe('challenge-res-456');
        if (sentBody.otp === '000000') {
          return jsonFetchResponse('Invalid verification code. 2 attempts remaining.', 400);
        }
        return jsonFetchResponse({
          accessToken: 'jwt-access-res',
          refreshToken: 'jwt-refresh-res',
          tokenType: 'Bearer',
          expiresInMs: 900000,
          newUser: false,
          user: RESIDENT_USER,
        });
      }
      if (url.endsWith('/residents/me/dashboard')) {
        return jsonFetchResponse(RESIDENT_DASHBOARD);
      }
      if (url.endsWith('/residents/me')) {
        return jsonFetchResponse(RESIDENT_DASHBOARD.profile);
      }
      if (url.endsWith('/residents/me/room')) {
        return jsonFetchResponse(RESIDENT_ROOM);
      }
      return jsonFetchResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    });

    const screen = render(<App />);

    expect(
      await screen.findByText('Protected by verified SMS OTP authentication and server-enforced JWT role security.')
    ).toBeTruthy();

    const phoneInput = await screen.findByTestId('mobile-phone-input');
    fireEvent.changeText(phoneInput, '9811112222');
    fireEvent.press(screen.getByTestId('send-otp-button'));

    const otpInput = await screen.findByTestId('otp-input');
    fireEvent.changeText(otpInput, '000000');
    fireEvent.press(screen.getByTestId('verify-otp-button'));

    expect(await screen.findByText(/Invalid verification code/i)).toBeTruthy();

    fireEvent.changeText(otpInput, '123456');
    fireEvent.press(screen.getByTestId('verify-otp-button'));

    expect(await screen.findByText('Emerald Girls PG - Room 204 (204-A)')).toBeTruthy();
    expect(verifyAttempt).toBe(2);

    // Verify Resident portal tab navigation works cleanly
    fireEvent.press(screen.getByText('My Room'));
    expect(await screen.findByText('Koramangala, Bengaluru')).toBeTruthy();
  });

  it('restores stored SecureStore session on boot and automatically refreshes tokens on 401', async () => {
    await SecureStore.setItemAsync(
      'pg_management_verified_session_v1',
      JSON.stringify({
        accessToken: 'expired-access-token',
        refreshToken: 'valid-refresh-token',
        user: OWNER_USER,
      })
    );

    let meCalls = 0;
    let refreshCalled = false;

    (globalThis.fetch as jest.Mock).mockImplementation((url: string, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string> | undefined;

      if (url.endsWith('/auth/me')) {
        meCalls += 1;
        if (headers?.Authorization === 'Bearer expired-access-token') {
          return jsonFetchResponse('Token expired', 401);
        }
        expect(headers?.Authorization).toBe('Bearer fresh-access-token');
        return jsonFetchResponse(OWNER_USER);
      }
      if (url.endsWith('/auth/refresh')) {
        refreshCalled = true;
        const sentBody = JSON.parse(String(init?.body ?? '{}'));
        expect(sentBody.refreshToken).toBe('valid-refresh-token');
        return jsonFetchResponse({
          accessToken: 'fresh-access-token',
          refreshToken: 'fresh-refresh-token',
          tokenType: 'Bearer',
          expiresInMs: 900000,
          newUser: false,
          user: OWNER_USER,
        });
      }
      if (url.endsWith('/owners/dashboard')) {
        expect(headers?.Authorization).toBe('Bearer fresh-access-token');
        return jsonFetchResponse(OWNER_DASHBOARD);
      }
      if (url.endsWith('/owners/me')) {
        return jsonFetchResponse(OWNER_PROFILE);
      }
      return jsonFetchResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    });

    const screen = render(<App />);

    expect(await screen.findByText('Mehta Residency Group')).toBeTruthy();
    expect(refreshCalled).toBe(true);
    expect(meCalls).toBe(2);

    const updatedRaw = await SecureStore.getItemAsync('pg_management_verified_session_v1');
    expect(updatedRaw).toContain('fresh-access-token');
    expect(updatedRaw).toContain('fresh-refresh-token');
  });
});
