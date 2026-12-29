import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Text, TouchableOpacity, View } from 'react-native';
import App from '../App';
import { ApiClientError, apiRequest } from '../src/api/apiClient';
import { fetchCurrentBackendUser } from '../src/api/authApi';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { PortalDataProvider, usePortalData } from '../src/context/PortalDataContext';
import { getDeviceBiometricCapabilities } from '../src/services/appSecurityService';
import { syncFcmDeviceToken, unregisterFcmDeviceToken } from '../src/services/fcmNotifications';

function rawJsonResponse(data: unknown, status = 200): Response {
  const payload = { success: status >= 200 && status < 300, message: status < 300 ? 'OK' : 'ERR', data };
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response;
}

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve(rawJsonResponse(data, status));
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Startup Performance, Timeouts & Progressive Loading', () => {
  const originalAuthProvider = process.env.EXPO_PUBLIC_AUTH_PROVIDER;

  beforeAll(() => {
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = 'backend';
  });

  afterAll(() => {
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = originalAuthProvider;
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    (SecureStore as unknown as { __resetStore: () => void }).__resetStore();
    await unregisterFcmDeviceToken();
  });

  it('aborts hung API and startup auth requests cleanly with ApiClientError on timeout', async () => {
    let capturedSignal: AbortSignal | undefined;
    globalThis.fetch = jest.fn((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal as AbortSignal | undefined;
      return new Promise<Response>(() => {
        // Intentionally never resolves to simulate stalled TCP socket
      });
    }) as unknown as typeof fetch;

    await expect(apiRequest('/health', { skipAuth: true, timeoutMs: 25 })).rejects.toThrow(
      ApiClientError
    );
    expect(capturedSignal?.aborted).toBe(true);

    await expect(fetchCurrentBackendUser(25)).rejects.toThrow(/timed out/i);
  });

  it('skips redundant SecureStore write on unchanged restored session and parallelizes biometric capability checks', async () => {
    const seeded = {
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
      user: {
        id: 'owner-1',
        email: null,
        phone: '+919800000001',
        fullName: 'Owner One',
        role: 'OWNER' as const,
        active: true,
      },
    };
    await SecureStore.setItemAsync('pg_management_verified_session_v1', JSON.stringify(seeded));
    const setItemSpy = jest.mocked(SecureStore.setItemAsync);
    setItemSpy.mockClear();

    globalThis.fetch = jest.fn((url: string) => {
      if (url.endsWith('/auth/me')) {
        return jsonResponse(seeded.user);
      }
      if (url.includes('/owners/dashboard')) {
        return jsonResponse({
          totalProperties: 1,
          totalRooms: 0,
          totalBeds: 0,
          occupiedBeds: 0,
          vacantBeds: 0,
          maintenanceBeds: 0,
          occupancyPercentage: 0,
          totalResidents: 0,
          activeBookings: 0,
          noticeGivenCount: 0,
          pendingKycCount: 0,
          openComplaintsCount: 0,
          inProgressComplaintsCount: 0,
          collectedThisMonth: 0,
          pendingRentTotal: 0,
          overdueRentTotal: 0,
          overdueInvoicesCount: 0,
          pendingInvitationsCount: 0,
        });
      }
      if (url.endsWith('/owners/me')) {
        return jsonResponse({ id: 'op-1', userId: 'owner-1', businessName: 'Fast Boot PG', kycVerified: true });
      }
      return jsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    }) as unknown as typeof fetch;

    const screen = render(<App />);
    expect(await screen.findByText('Fast Boot PG')).toBeTruthy();

    // Session JSON was unchanged, so SecureStore.setItemAsync must NOT have been re-invoked for session key
    const sessionWrites = setItemSpy.mock.calls.filter(
      ([key]) => key === 'pg_management_verified_session_v1'
    );
    expect(sessionWrites).toHaveLength(0);

    // Parallel biometric check resolves cleanly even when mocks run concurrently
    (LocalAuthentication.hasHardwareAsync as jest.Mock).mockResolvedValueOnce(true);
    (LocalAuthentication.isEnrolledAsync as jest.Mock).mockResolvedValueOnce(true);
    (LocalAuthentication.supportedAuthenticationTypesAsync as jest.Mock).mockResolvedValueOnce([1, 2]);
    const caps = await getDeviceBiometricCapabilities();
    expect(caps.supportsFingerprint).toBe(true);
    expect(caps.supportsFace).toBe(true);
  });

  it('displays Owner dashboard immediately after Phase 1 while secondary requests remain pending or fail', async () => {
    await SecureStore.setItemAsync(
      'pg_management_verified_session_v1',
      JSON.stringify({
        accessToken: 'owner-acc',
        refreshToken: 'owner-ref',
        user: {
          id: 'owner-1',
          email: null,
          phone: '+919800000001',
          fullName: 'Rohan',
          role: 'OWNER',
          active: true,
        },
      })
    );

    const pendingRooms = createDeferred<Response>();

    globalThis.fetch = jest.fn((url: string) => {
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          id: 'owner-1',
          email: null,
          phone: '+919800000001',
          fullName: 'Rohan',
          role: 'OWNER',
          active: true,
        });
      }
      if (url.includes('/owners/dashboard')) {
        return jsonResponse({
          totalProperties: 1,
          totalRooms: 2,
          totalBeds: 4,
          occupiedBeds: 3,
          vacantBeds: 1,
          maintenanceBeds: 0,
          occupancyPercentage: 75,
          totalResidents: 3,
          activeBookings: 3,
          noticeGivenCount: 0,
          pendingKycCount: 0,
          openComplaintsCount: 0,
          inProgressComplaintsCount: 0,
          collectedThisMonth: 12000,
          pendingRentTotal: 0,
          overdueRentTotal: 0,
          overdueInvoicesCount: 0,
          pendingInvitationsCount: 0,
        });
      }
      if (url.endsWith('/owners/me')) {
        return jsonResponse({
          id: 'op-1',
          userId: 'owner-1',
          businessName: 'Instant Owner Dashboard',
          kycVerified: true,
        });
      }
      if (url.includes('/rooms/search')) {
        return pendingRooms.promise;
      }
      // Simulate secondary failures without breaking dashboard
      if (url.includes('/complaints/search') || url.endsWith('/food-menu')) {
        return Promise.reject(new Error('Secondary timeout'));
      }
      return jsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    }) as unknown as typeof fetch;

    const screen = render(<App />);

    // Dashboard renders while noncritical room data is still pending.
    expect(await screen.findByText('Instant Owner Dashboard')).toBeTruthy();
    expect(screen.getByText('3/4')).toBeTruthy();

    await act(async () => {
      pendingRooms.resolve(
        rawJsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false })
      );
    });

    // Dashboard remains cleanly mounted even though /complaints/search and /food-menu rejected
    expect(screen.getByText('Instant Owner Dashboard')).toBeTruthy();
  });

  it('prevents stale background responses from overwriting wiped state after logout or account switch', async () => {
    const ownerPropsDeferred = createDeferred<Response>();
    const ownerNotifsDeferred = createDeferred<Response>();

    await SecureStore.setItemAsync(
      'pg_management_verified_session_v1',
      JSON.stringify({
        accessToken: 'owner-a-acc',
        refreshToken: 'owner-a-ref',
        user: {
          id: 'owner-A',
          email: null,
          phone: '+919800000001',
          fullName: 'Owner A',
          role: 'OWNER',
          active: true,
        },
      })
    );

    let currentFetchUser = {
      id: 'owner-A',
      email: null,
      phone: '+919800000001',
      fullName: 'Owner A',
      role: 'OWNER',
      active: true,
    };

    globalThis.fetch = jest.fn((url: string, init?: RequestInit) => {
      const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';
      if (url.endsWith('/auth/me')) {
        return jsonResponse(currentFetchUser);
      }
      if (url.includes('/owners/dashboard')) {
        return jsonResponse({
          totalProperties: 1,
          totalRooms: 0,
          totalBeds: 0,
          occupiedBeds: 0,
          vacantBeds: 0,
          maintenanceBeds: 0,
          occupancyPercentage: 0,
          totalResidents: 0,
          activeBookings: 0,
          noticeGivenCount: 0,
          pendingKycCount: 0,
          openComplaintsCount: 0,
          inProgressComplaintsCount: 0,
          collectedThisMonth: 0,
          pendingRentTotal: 0,
          overdueRentTotal: 0,
          overdueInvoicesCount: 0,
          pendingInvitationsCount: 0,
        });
      }
      if (url.endsWith('/owners/me')) {
        return jsonResponse({ id: 'op-a', userId: 'owner-A', businessName: 'Owner A PG', kycVerified: true });
      }
      if (url.includes('/properties/search')) {
        return ownerPropsDeferred.promise;
      }
      if (url.endsWith('/notifications') && authHeader.includes('owner-a-acc')) {
        return ownerNotifsDeferred.promise;
      }
      if (url.endsWith('/residents/me/dashboard')) {
        return jsonResponse({
          profile: { id: 'rp-b', userId: 'res-B', ownerId: 'owner-A', fullName: 'Resident B', phone: '+919822223333', kycVerified: true },
          assignedRoom: null,
          outstandingBalance: 0,
          overdueBalance: 0,
          overdueInvoicesCount: 0,
          pendingInvoicesCount: 0,
          nextDueAmount: 0,
          openComplaintsCount: 0,
          resolvedComplaintsCount: 0,
          activeAnnouncementsCount: 0,
          recentAnnouncements: [],
        });
      }
      if (url.endsWith('/auth/logout')) {
        return jsonResponse(null);
      }
      if (url.endsWith('/auth/otp/verify')) {
        return jsonResponse({
          accessToken: 'res-b-acc',
          refreshToken: 'res-b-ref',
          user: {
            id: 'res-B',
            email: null,
            phone: '+919822223333',
            fullName: 'Resident B',
            role: 'RESIDENT',
            active: true,
          },
        });
      }
      if (url.endsWith('/auth/otp/request')) {
        return jsonResponse({ challengeId: 'cid-b', phone: '+919822223333', expiresInSeconds: 300, resendCooldownSeconds: 60 });
      }
      return jsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    }) as unknown as typeof fetch;

    const Probe: React.FC = () => {
      const { user, signOut, requestOtp, verifyOtp } = useAuth();
      const { properties, notifications, residentDashboard } = usePortalData();
      return (
        <View>
          <Text testID="probe-user">{user?.id ?? 'logged-out'}</Text>
          <Text testID="probe-props">{String(properties.length)}</Text>
          <Text testID="probe-notifs">{String(notifications.length)}</Text>
          <Text testID="probe-res-name">{residentDashboard?.profile?.fullName ?? 'none'}</Text>
          <TouchableOpacity testID="probe-logout" onPress={() => void signOut()} />
          <TouchableOpacity
            testID="probe-login-b"
            onPress={async () => {
              currentFetchUser = {
                id: 'res-B',
                email: null,
                phone: '+919822223333',
                fullName: 'Resident B',
                role: 'RESIDENT',
                active: true,
              };
              await requestOtp({ phone: '9822223333' });
            }}
          />
          <TouchableOpacity testID="probe-verify-b" onPress={() => void verifyOtp('123456')} />
        </View>
      );
    };

    const screen = render(
      <AuthProvider>
        <PortalDataProvider>
          <Probe />
        </PortalDataProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('probe-user').props.children).toBe('owner-A');
    });

    // Logout while Owner A secondary requests are still pending
    await act(async () => {
      fireEvent.press(screen.getByTestId('probe-logout'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('probe-user').props.children).toBe('logged-out');
    });

    // Stale Owner A background response resolves AFTER logout -> must NOT overwrite wiped state
    await act(async () => {
      ownerPropsDeferred.resolve(
        rawJsonResponse({
          items: [{ id: 'stale-prop', ownerId: 'owner-A', name: 'Stale PG' }],
          page: 0,
          size: 12,
          totalElements: 1,
          totalPages: 1,
          hasNext: false,
          hasPrevious: false,
        })
      );
    });
    expect(screen.getByTestId('probe-props').props.children).toBe('0');

    // Switch to Resident B and verify Owner A notification never bleeds into Resident B
    await act(async () => {
      fireEvent.press(screen.getByTestId('probe-login-b'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('probe-verify-b'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('probe-user').props.children).toBe('res-B');
      expect(screen.getByTestId('probe-res-name').props.children).toBe('Resident B');
    });

    await act(async () => {
      ownerNotifsDeferred.resolve(
        rawJsonResponse([{ id: 'stale-notif', title: 'Stale Owner Notif', body: 'x', read: false, createdAt: '2026-01-01T00:00:00Z' }])
      );
    });
    expect(screen.getByTestId('probe-notifs').props.children).toBe('0');
  });

  it('displays Resident dashboard immediately after Phase 1 while secondary requests remain pending and defers FCM sync until after Phase 1', async () => {
    await SecureStore.setItemAsync(
      'pg_management_verified_session_v1',
      JSON.stringify({
        accessToken: 'res-acc',
        refreshToken: 'res-ref',
        user: {
          id: 'res-1',
          email: null,
          phone: '+919822334455',
          fullName: 'Preethi Reddy',
          role: 'RESIDENT',
          active: true,
        },
      })
    );

    const callOrder: string[] = [];
    const pendingDash = createDeferred<Response>();
    const pendingInvoices = createDeferred<Response>();
    const messagingFactory = require('@react-native-firebase/messaging') as jest.Mock;
    messagingFactory.mockReturnValue({
      requestPermission: jest.fn(async () => 1),
      getToken: jest.fn(async () => {
        callOrder.push('fcm_get_token');
        return 'fcm-res-tok-1';
      }),
      onMessage: jest.fn(() => jest.fn()),
      onTokenRefresh: jest.fn(() => jest.fn()),
    });

    globalThis.fetch = jest.fn((url: string) => {
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          id: 'res-1',
          email: null,
          phone: '+919822334455',
          fullName: 'Preethi Reddy',
          role: 'RESIDENT',
          active: true,
        });
      }
      if (url.endsWith('/residents/me/dashboard')) {
        callOrder.push('resident_dashboard_start');
        return pendingDash.promise;
      }
      if (url.includes('/invoices/search')) {
        callOrder.push('invoices_secondary');
        return pendingInvoices.promise;
      }
      if (url.endsWith('/notifications/device-tokens')) {
        callOrder.push('fcm_register');
        return jsonResponse({});
      }
      return jsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    }) as unknown as typeof fetch;

    const screen = render(<App />);

    await waitFor(() => {
      expect(callOrder).toContain('resident_dashboard_start');
    });
    // FCM must NOT have registered before critical dashboard completes
    expect(callOrder).not.toContain('fcm_register');

    await act(async () => {
      pendingDash.resolve(
        rawJsonResponse({
          profile: {
            id: 'rp-1',
            userId: 'res-1',
            ownerId: 'owner-1',
            fullName: 'Preethi Reddy',
            email: null,
            phone: '+919822334455',
            kycVerified: true,
          },
          assignedRoom: null,
          outstandingBalance: 0,
          overdueBalance: 0,
          overdueInvoicesCount: 0,
          pendingInvoicesCount: 0,
          nextDueAmount: 0,
          openComplaintsCount: 0,
          resolvedComplaintsCount: 0,
          activeAnnouncementsCount: 0,
          recentAnnouncements: [],
        })
      );
    });

    // Resident Home displays immediately while /invoices/search is still pending!
    expect(await screen.findByText(/Good (morning|afternoon|evening), Preethi/)).toBeTruthy();

    await waitFor(() => {
      expect(callOrder).toContain('fcm_register');
    });

    await act(async () => {
      pendingInvoices.resolve(
        rawJsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false })
      );
    });
  });

  it('does not register an old account after a delayed notification permission response', async () => {
    const messaging = require('@react-native-firebase/messaging') as jest.Mock;
    let allow!: (result: number) => void;
    const permission = new Promise<number>(resolve => { allow = resolve; });
    const getToken = jest.fn(async () => 'old-account-token');
    messaging.mockReturnValue({ requestPermission: () => permission, getToken });
    const pending = syncFcmDeviceToken('owner-signed-out');
    await unregisterFcmDeviceToken();
    allow(1);
    await expect(pending).resolves.toBeNull();
    expect(getToken).not.toHaveBeenCalled();
  });

  it('handles duplicate 409 device-token FCM registration safely', async () => {
    const messagingFactory = require('@react-native-firebase/messaging') as jest.Mock;
    messagingFactory.mockReturnValue({
      requestPermission: jest.fn(async () => 1),
      getToken: jest.fn(async () => 'fcm-tok-dup-1'),
      onMessage: jest.fn(() => jest.fn()),
      onTokenRefresh: jest.fn(() => jest.fn()),
    });

    globalThis.fetch = jest.fn((url: string) => {
      if (url.endsWith('/notifications/device-tokens')) {
        return jsonResponse({ error: 'Duplicate token' }, 409);
      }
      return jsonResponse({});
    }) as unknown as typeof fetch;

    await expect(syncFcmDeviceToken('owner-1')).resolves.toBe('fcm-tok-dup-1');
  });
});
