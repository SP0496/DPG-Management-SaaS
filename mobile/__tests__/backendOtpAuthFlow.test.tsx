import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import App from '../App';
import { StyleSheet } from 'react-native';

// Don't mock Linking - it causes TurboModuleRegistry errors and NavigationContainer
// doesn't process deep links in tests anyway. We'll manually simulate the invite flow.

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

  beforeEach(async () => {
    jest.clearAllMocks();
    (SecureStore as unknown as { __resetStore: () => void }).__resetStore();
    await SecureStore.setItemAsync('pg_app_security_config_v1', JSON.stringify({ hasConfiguredLocalSecurity: true }));
    globalThis.fetch = jest.fn();
  });

  it('keeps a contained logo and accessible back control through owner signup', async () => {
    const screen = render(<App />);
    expect(screen.queryByTestId('auth-back')).toBeNull();
    fireEvent.press(await screen.findByTestId('owner-portal'));
    expect(await screen.findByText('Welcome Back')).toBeTruthy();
    const logo = screen.getByTestId('login-brand-logo');
    expect(logo.props.resizeMode).toBe('contain');
    expect(StyleSheet.flatten(logo.props.style)).toMatchObject({ width: '100%', height: '100%' });
    expect(StyleSheet.flatten(screen.getByTestId('auth-logo-frame').props.style)).toMatchObject({ width: '100%', maxWidth: 220, aspectRatio: 4 });
    fireEvent.press(screen.getByText('Sign Up'));
    expect(await screen.findByText('Create Your Owner Account')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId('auth-back').props.style)).toMatchObject({ width: 44, height: 44 });
    expect(screen.getByTestId('auth-scroll')).toBeTruthy();
    fireEvent.press(screen.getByTestId('auth-back'));
    expect(await screen.findByText('Welcome Back')).toBeTruthy();
    expect(screen.queryByTestId('registration-email-input')).toBeNull();
    fireEvent.press(screen.getByTestId('auth-back'));
    expect(await screen.findByTestId('owner-portal')).toBeTruthy();
  });

  it('validates owner registration and sends the email only with phone verification', async () => {
    const email = 'owner@example.com';
    const fetchMock = jest.mocked(globalThis.fetch);
    fetchMock.mockImplementation((url, init) => {
      if (String(url).endsWith('/auth/otp/request')) {
        return jsonFetchResponse({
          challengeId: 'owner-signup-challenge',
          phone: OWNER_USER.phone,
          expiresInSeconds: 300,
          resendCooldownSeconds: 30,
        });
      }
      if (String(url).endsWith('/auth/otp/verify')) {
        expect(JSON.parse(String(init?.body))).toEqual({
          phone: OWNER_USER.phone,
          otp: '123456',
          challengeId: 'owner-signup-challenge',
          fullName: OWNER_USER.fullName,
          registrationEmail: email,
        });
        return jsonFetchResponse({
          user: { ...OWNER_USER, email }, newUser: true, accessToken: 'signup-access',
          refreshToken: 'signup-refresh', tokenType: 'Bearer', expiresInMs: 3600000,
        });
      }
      if (String(url).includes('/owners/dashboard')) return jsonFetchResponse(OWNER_DASHBOARD);
      if (String(url).endsWith('/owners/me')) return jsonFetchResponse(OWNER_PROFILE);
      return jsonFetchResponse({ items: [], totalPages: 0 });
    });

    const screen = render(<App />);
    fireEvent.press(await screen.findByTestId('owner-portal'));
    fireEvent.press(await screen.findByText('Sign Up'));
    fireEvent.changeText(screen.getByTestId('mobile-fullname-input'), OWNER_USER.fullName);
    fireEvent.changeText(screen.getByTestId('mobile-phone-input'), '9800000001');
    fireEvent.changeText(screen.getByTestId('registration-email-input'), 'bad email');
    fireEvent.press(screen.getByTestId('send-otp-button'));
    expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/auth/otp/request'), expect.anything());

    fireEvent.changeText(screen.getByTestId('registration-email-input'), email);
    fireEvent.press(screen.getByTestId('send-otp-button'));
    expect(await screen.findByText('Resend OTP in 00:30')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/auth/otp/verify'), expect.anything());

    fireEvent.changeText(screen.getByTestId('otp-input'), '123456');
    fireEvent.press(screen.getByTestId('verify-otp-button'));
    expect(await screen.findByText('Mobile number verified.')).toBeTruthy();
    expect(await screen.findByText('Mehta Residency Group')).toBeTruthy();
  }, 20000);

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
      if (url.includes('/owners/dashboard')) {
        return jsonFetchResponse(OWNER_DASHBOARD);
      }
      if (url.endsWith('/owners/me')) {
        return jsonFetchResponse(OWNER_PROFILE);
      }
      return jsonFetchResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    });

    const screen = render(<App />);
    fireEvent.press(await screen.findByTestId('owner-portal'));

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
    fireEvent.press(screen.getByTestId('owner-tab-account'));
    fireEvent.press(await screen.findByText('Log Out'));
    expect(await screen.findByText('Log out of GrihaSutra Kendra?')).toBeTruthy();
    fireEvent.press(screen.getByText('Cancel'));
    expect(screen.queryByTestId('owner-confirm-logout')).toBeNull();
    expect(logoutCalled).toBe(false);
    expect(await SecureStore.getItemAsync('pg_management_verified_session_v1')).toContain('jwt-access-owner');
    fireEvent.press(screen.getByText('Log Out'));
    fireEvent.press(await screen.findByTestId('owner-confirm-logout'));

    await waitFor(() => {
      expect(logoutCalled).toBe(true);
    });

    // Returns to login screen and wipes SecureStore session
    expect(await screen.findByTestId('owner-portal')).toBeTruthy();
    expect(await SecureStore.getItemAsync('pg_management_verified_session_v1')).toBeNull();
  });

  it('opens a Resident invitation link, retries OTP, and routes to the Resident portal', async () => {
    let verifyAttempt = 0;
    const invite = 'PGI-invited-resident';

    (globalThis.fetch as jest.Mock).mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/invitations/verify')) {
        expect(JSON.parse(String(init?.body))).toEqual({ phone: '+919811112222', inviteCode: invite });
        return jsonFetchResponse({ status: 'VERIFIED' });
      }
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
        expect(sentBody.inviteCode).toBe(invite);
        expect(sentBody.role).toBeUndefined();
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
      if (url.endsWith('/auth/me')) {
        return jsonFetchResponse(RESIDENT_USER);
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
    fireEvent.press(await screen.findByTestId('tenant-portal'));

    // Wait for bootstrap to complete (phone input appears after bootstrap)
    await screen.findByTestId('mobile-phone-input');

    // Manually click "Have an invitation link? Verify here" to show the invite field
    // (deep linking doesn't auto-process in tests)
    fireEvent.press(screen.getByText('Have an invitation link? Verify here'));
    const inviteInput = await screen.findByTestId('mobile-invite-code-input');
    // Manually set the invite code (simulating deep link pre-fill)
    fireEvent.changeText(inviteInput, invite);
    expect(inviteInput.props.value).toBe(invite);

    const phoneInput = screen.getByTestId('mobile-phone-input');
    fireEvent.changeText(phoneInput, '9811112222');
    fireEvent.press(screen.getByTestId('send-otp-button'));

    const otpInput = await screen.findByTestId('otp-input');
    fireEvent.changeText(otpInput, '000000');
    fireEvent.press(screen.getByTestId('verify-otp-button'));

    expect(await screen.findByText(/Invalid verification code/i)).toBeTruthy();

    fireEvent.changeText(otpInput, '123456');
    fireEvent.press(screen.getByTestId('verify-otp-button'));

    expect(await screen.findByText('Emerald Girls PG')).toBeTruthy();
    expect(screen.getByText('Room 204 · Bed 204-A')).toBeTruthy();
    expect(verifyAttempt).toBe(2);

    // Verify Resident portal tab navigation works cleanly
    fireEvent.press(screen.getByText('My Room & Property'));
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
      if (url.includes('/owners/dashboard')) {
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
    expect(screen.queryByText('Mobile number verified.')).toBeNull();
    expect(refreshCalled).toBe(true);
    expect(meCalls).toBe(2);

    const updatedRaw = await SecureStore.getItemAsync('pg_management_verified_session_v1');
    expect(updatedRaw).toContain('fresh-access-token');
    expect(updatedRaw).toContain('fresh-refresh-token');
  });
});
