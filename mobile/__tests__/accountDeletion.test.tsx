import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiClientError, registerApiAuthHooks } from '../src/api/apiClient';
import { deleteMyAccount } from '../src/api/authApi';
import { pgApi } from '../src/api/pgApi';
import { DeleteAccountModal } from '../src/components/DeleteAccountModal';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { OwnerProfileScreen } from '../src/screens/owner/OwnerProfileScreen';
import { SettingsScreen } from '../src/screens/resident/ResidentProfileScreen';
import { resetFcmRegistrationState } from '../src/services/fcmNotifications';

const SESSION_KEY = 'pg_management_verified_session_v1';
const SECURITY_CONFIG_KEY = 'pg_app_security_config_v1';
const PIN_CREDENTIAL_KEY = 'pg_app_pin_credential_v1';

const mockNavigate = jest.fn();
const mockSetParams = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    setParams: mockSetParams,
  }),
  useRoute: () => ({ params: { action: 'settings' } }),
}));

jest.mock('../src/components/SecuritySettingsSection', () => ({
  SecuritySettingsSection: () => null,
}));

const mockPortalData = {
  ownerProfile: {
    id: 'op-1',
    userId: 'owner-1',
    businessName: 'Skyline Living PG',
    panNumber: 'ABCDE1234F',
    gstNumber: null,
    merchantOnboardingStatus: 'NOT_STARTED',
    settlementAccountMasked: null,
    kycVerified: true,
  },
  ownerProperties: [
    {
      id: 'prop-1',
      ownerId: 'owner-1',
      name: 'Skyline Towers',
      defaultBillingDay: 5,
      gracePeriodDays: 3,
      lateFeeAmount: 250,
    },
  ],
  dashboardStats: { activeBookings: 0 },
  selectedProperty: {
    id: 'prop-1',
    ownerId: 'owner-1',
    name: 'Skyline Towers',
    defaultBillingDay: 5,
    gracePeriodDays: 3,
    lateFeeAmount: 250,
  },
  notificationPreferences: {
    paymentAlertsEnabled: true,
    overdueRemindersEnabled: true,
    dueRemindersEnabled: true,
    ownerExceptionAlertsEnabled: true,
    overdueRepeatDays: 3,
  },
  refreshing: false,
  mutating: false,
  error: null,
  clearError: jest.fn(),
  refreshAll: jest.fn(),
  updateOwnerBusinessProfile: jest.fn(),
  updateNotificationPreferences: jest.fn(),
  fetchNotificationPreferences: jest.fn(),
};

jest.mock('../src/context/PortalDataContext', () => ({
  usePortalData: () => mockPortalData,
}));

const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 24, left: 0, right: 0, bottom: 16 },
};

function okJson(data: unknown = null, status = 200) {
  const payload = { success: true, message: 'OK', data };
  return Promise.resolve({
    ok: true,
    status,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response);
}

function errJson(message: string, status = 409) {
  const payload = { success: false, status, message };
  return Promise.resolve({
    ok: false,
    status,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response);
}

const AuthProbe: React.FC = () => {
  const { user, isBootstrapping } = useAuth();
  if (isBootstrapping) return <Text testID="auth-probe">BOOTSTRAPPING</Text>;
  return <Text testID="auth-probe">{user ? `SIGNED_IN:${user.role}` : 'GUEST'}</Text>;
};

async function seedSession(role: 'OWNER' | 'RESIDENT') {
  const user =
    role === 'OWNER'
      ? {
          id: 'owner-1',
          email: 'owner@example.com',
          phone: '+919800000001',
          fullName: 'Rohan Malhotra',
          role: 'OWNER' as const,
          active: true,
        }
      : {
          id: 'res-1',
          email: 'resident@example.com',
          phone: '+919822334455',
          fullName: 'Siddharth Rao',
          role: 'RESIDENT' as const,
          active: true,
        };

  await SecureStore.setItemAsync(
    SECURITY_CONFIG_KEY,
    JSON.stringify({ hasConfiguredLocalSecurity: true, pinEnabled: true })
  );
  await SecureStore.setItemAsync(
    PIN_CREDENTIAL_KEY,
    JSON.stringify({ pinHash: 'hash', pinSalt: 'salt', pinLength: 4, failedAttempts: 0, lockedUntil: null })
  );
  await SecureStore.setItemAsync(
    SESSION_KEY,
    JSON.stringify({
      accessToken: `${role.toLowerCase()}-access-token`,
      refreshToken: `${role.toLowerCase()}-refresh-token`,
      user,
    })
  );
  return user;
}

describe('Account deletion API, modal guard, and Owner/Resident flows (ACCT-02)', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    jest.clearAllMocks();
    (SecureStore as unknown as { __resetStore: () => void }).__resetStore();
    registerApiAuthHooks(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    registerApiAuthHooks(null);
  });

  it('deleteMyAccount sends DELETE /users/me with Bearer token and optional trimmed reason', async () => {
    const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>(() => okJson(null));
    global.fetch = fetchMock as unknown as typeof fetch;

    registerApiAuthHooks({
      getAccessToken: () => 'bearer-123',
      getRefreshToken: () => 'refresh-123',
      onTokensRefreshed: jest.fn(),
      onUnauthorizedPermanent: jest.fn(),
    });

    await deleteMyAccount('   ');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [firstUrl, firstInit] = fetchMock.mock.calls[0];
    expect(firstUrl).toMatch(/\/users\/me$/);
    expect(firstInit?.method).toBe('DELETE');
    expect((firstInit?.headers as Record<string, string>).Authorization).toBe('Bearer bearer-123');
    expect(firstInit?.body).toBeUndefined();

    const longReason = `  Moving out. ${'x'.repeat(280)}  `;
    await deleteMyAccount(longReason);
    const [, secondInit] = fetchMock.mock.calls[1];
    const parsedBody = JSON.parse(String(secondInit?.body)) as { reason: string };
    expect(parsedBody.reason.length).toBe(250);
    expect(parsedBody.reason.startsWith('Moving out.')).toBe(true);
  });

  it('resetFcmRegistrationState clears local state with zero HTTP calls', () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    const deactivateSpy = jest.spyOn(pgApi, 'deactivateDeviceToken');

    resetFcmRegistrationState();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(deactivateSpy).not.toHaveBeenCalled();
  });

  it('DeleteAccountModal requires exact DELETE confirmation, surfaces 409 errors, and clears state on reopen', async () => {
    const onCancel = jest.fn();
    const onConfirm = jest
      .fn()
      .mockRejectedValueOnce(new ApiClientError(409, 'Resolve active stays before deleting your account.'));

    const screen = render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <DeleteAccountModal
          visible
          roleLabel="Owner"
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      </SafeAreaProvider>
    );

    expect(screen.getByText(/Deleted \/ Anonymized immediately/i)).toBeTruthy();
    expect(screen.getByText(/Legally retained/i)).toBeTruthy();

    const confirmBtn = screen.getByTestId('delete-account-confirm-button');
    const input = screen.getByTestId('delete-account-confirm-input');
    const reasonInput = screen.getByTestId('delete-account-reason-input');

    expect(confirmBtn.props.accessibilityState?.disabled).toBe(true);

    fireEvent.changeText(input, 'DEL');
    expect(confirmBtn.props.accessibilityState?.disabled).toBe(true);

    fireEvent.changeText(input, 'delete');
    expect(confirmBtn.props.accessibilityState?.disabled).toBe(true);

    fireEvent.changeText(input, ' DELETE ');
    expect(confirmBtn.props.accessibilityState?.disabled).toBe(false);

    fireEvent.changeText(reasonInput, 'No longer managing PG');
    fireEvent.press(confirmBtn);

    const errorNode = await screen.findByTestId('delete-account-error-text');
    expect(errorNode.props.children).toBe('Resolve active stays before deleting your account.');
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).toHaveBeenCalledWith('No longer managing PG');

    // Closing and reopening clears confirmation input, reason, and error text.
    screen.rerender(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <DeleteAccountModal
          visible={false}
          roleLabel="Owner"
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      </SafeAreaProvider>
    );
    screen.rerender(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <DeleteAccountModal
          visible
          roleLabel="Owner"
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      </SafeAreaProvider>
    );

    expect(screen.getByTestId('delete-account-confirm-input').props.value).toBe('');
    expect(screen.getByTestId('delete-account-reason-input').props.value).toBe('');
    expect(screen.queryByTestId('delete-account-error-text')).toBeNull();
  });

  it('Owner 409 blocker shows inline error and preserves SecureStore session', async () => {
    const owner = await seedSession('OWNER');
    const fetchMock = jest.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/me')) return okJson(owner);
      if (url.endsWith('/users/me') && init?.method === 'DELETE') {
        return errJson('Resolve active stays before deleting your account.', 409);
      }
      return errJson(`Unexpected call: ${init?.method ?? 'GET'} ${url}`, 500);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const screen = render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <AuthProvider>
          <AuthProbe />
          <OwnerProfileScreen />
        </AuthProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => expect(screen.getByTestId('auth-probe').props.children).toBe('SIGNED_IN:OWNER'));

    fireEvent.press(await screen.findByTestId('owner-delete-account-button'));
    fireEvent.changeText(await screen.findByTestId('delete-account-confirm-input'), 'DELETE');
    fireEvent.press(screen.getByTestId('delete-account-confirm-button'));

    const errText = await screen.findByTestId('delete-account-error-text');
    expect(errText.props.children).toBe('Resolve active stays before deleting your account.');
    expect(screen.getByTestId('auth-probe').props.children).toBe('SIGNED_IN:OWNER');
    expect(await SecureStore.getItemAsync(SESSION_KEY)).not.toBeNull();
    expect(await SecureStore.getItemAsync(SECURITY_CONFIG_KEY)).not.toBeNull();
    expect(await SecureStore.getItemAsync(PIN_CREDENTIAL_KEY)).not.toBeNull();
  });

  it('Owner happy path wipes session & local security without post-delete FCM HTTP call and logs out', async () => {
    const owner = await seedSession('OWNER');
    const deactivateSpy = jest.spyOn(pgApi, 'deactivateDeviceToken');
    const fetchMock = jest.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/me')) return okJson(owner);
      if (url.endsWith('/users/me') && init?.method === 'DELETE') return okJson(null);
      return errJson(`Unexpected call: ${init?.method ?? 'GET'} ${url}`, 500);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const screen = render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <AuthProvider>
          <AuthProbe />
          <OwnerProfileScreen />
        </AuthProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => expect(screen.getByTestId('auth-probe').props.children).toBe('SIGNED_IN:OWNER'));

    fireEvent.press(await screen.findByTestId('owner-delete-account-button'));
    fireEvent.changeText(await screen.findByTestId('delete-account-confirm-input'), 'DELETE');
    fireEvent.press(screen.getByTestId('delete-account-confirm-button'));

    await waitFor(() => expect(screen.getByTestId('auth-probe').props.children).toBe('GUEST'));
    expect(deactivateSpy).not.toHaveBeenCalled();
    expect(await SecureStore.getItemAsync(SESSION_KEY)).toBeNull();
    expect(await SecureStore.getItemAsync(SECURITY_CONFIG_KEY)).toBeNull();
    expect(await SecureStore.getItemAsync(PIN_CREDENTIAL_KEY)).toBeNull();
    const deleteCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith('/users/me') && (init as RequestInit)?.method === 'DELETE'
    );
    expect(deleteCall).toBeTruthy();
    const fcmCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('device-token'));
    expect(fcmCalls).toHaveLength(0);
  });

  it('Resident 409 blocker shows inline error and preserves SecureStore session', async () => {
    const resident = await seedSession('RESIDENT');
    const fetchMock = jest.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/me')) return okJson(resident);
      if (url.endsWith('/users/me') && init?.method === 'DELETE') {
        return errJson('Settle unpaid invoices before deleting your account.', 409);
      }
      return errJson(`Unexpected call: ${init?.method ?? 'GET'} ${url}`, 500);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const screen = render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <AuthProvider>
          <AuthProbe />
          <SettingsScreen />
        </AuthProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => expect(screen.getByTestId('auth-probe').props.children).toBe('SIGNED_IN:RESIDENT'));

    fireEvent.press(await screen.findByTestId('resident-delete-account-button'));
    fireEvent.changeText(await screen.findByTestId('delete-account-confirm-input'), 'DELETE');
    fireEvent.press(screen.getByTestId('delete-account-confirm-button'));

    const errText = await screen.findByTestId('delete-account-error-text');
    expect(errText.props.children).toBe('Settle unpaid invoices before deleting your account.');
    expect(screen.getByTestId('auth-probe').props.children).toBe('SIGNED_IN:RESIDENT');
    expect(await SecureStore.getItemAsync(SESSION_KEY)).not.toBeNull();
    expect(await SecureStore.getItemAsync(SECURITY_CONFIG_KEY)).not.toBeNull();
  });

  it('Resident happy path wipes session & local security without post-delete FCM HTTP call and logs out', async () => {
    const resident = await seedSession('RESIDENT');
    const deactivateSpy = jest.spyOn(pgApi, 'deactivateDeviceToken');
    const fetchMock = jest.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/me')) return okJson(resident);
      if (url.endsWith('/users/me') && init?.method === 'DELETE') return okJson(null);
      return errJson(`Unexpected call: ${init?.method ?? 'GET'} ${url}`, 500);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const screen = render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <AuthProvider>
          <AuthProbe />
          <SettingsScreen />
        </AuthProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => expect(screen.getByTestId('auth-probe').props.children).toBe('SIGNED_IN:RESIDENT'));

    fireEvent.press(await screen.findByTestId('resident-delete-account-button'));
    fireEvent.changeText(await screen.findByTestId('delete-account-confirm-input'), 'DELETE');
    fireEvent.press(screen.getByTestId('delete-account-confirm-button'));

    await waitFor(() => expect(screen.getByTestId('auth-probe').props.children).toBe('GUEST'));
    expect(deactivateSpy).not.toHaveBeenCalled();
    expect(await SecureStore.getItemAsync(SESSION_KEY)).toBeNull();
    expect(await SecureStore.getItemAsync(SECURITY_CONFIG_KEY)).toBeNull();
    expect(await SecureStore.getItemAsync(PIN_CREDENTIAL_KEY)).toBeNull();
    const fcmCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('device-token'));
    expect(fcmCalls).toHaveLength(0);
  });
});
