import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import * as SecureStore from 'expo-secure-store';
import { AuthProvider } from '../src/context/AuthContext';
import { PortalDataProvider } from '../src/context/PortalDataContext';
import { OwnerNavigator, OwnerStackParamList } from '../src/navigation/OwnerNavigator';

function jsonResponse(data: unknown, status = 200) {
  const payload = { success: true, message: 'OK', data };
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response);
}

describe('Owner Rooms & Beds Navigation and Residents Bed Assignment Flow', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    (SecureStore as unknown as { __resetStore: () => void }).__resetStore();
    await SecureStore.setItemAsync(
      'pg_management_verified_session_v1',
      JSON.stringify({
        accessToken: 'owner-access-token',
        refreshToken: 'owner-refresh-token',
        user: {
          id: 'owner-1',
          email: null,
          phone: '+919800000001',
          fullName: 'Rohan Malhotra',
          role: 'OWNER',
          active: true,
        },
      })
    );
  });

  it('navigates to RoomsBeds from Properties and Residents, preserves Dashboard shortcut, and refreshes vacant beds upon return', async () => {
    let createdBeds: Array<{
      id: string;
      ownerId: string;
      propertyId: string;
      roomId: string;
      bedCode: string;
      status: 'VACANT' | 'OCCUPIED';
    }> = [];
    let createdRooms: Array<{
      id: string;
      ownerId: string;
      propertyId: string;
      roomNumber: string;
      floorNumber: number;
      sharingType: string;
      baseMonthlyRent: number;
      hasAttachedBathroom: boolean;
      hasBalcony: boolean;
      active: boolean;
      totalBeds: number;
      occupiedBeds: number;
      vacantBeds: number;
      maintenanceBeds: number;
      occupancyPercentage: number;
      beds: typeof createdBeds;
    }> = [];

    const fetchMock = jest.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';

      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          id: 'owner-1',
          email: null,
          phone: '+919800000001',
          fullName: 'Rohan Malhotra',
          role: 'OWNER',
          active: true,
        });
      }
      if (url.endsWith('/owners/dashboard')) {
        return jsonResponse({
          totalProperties: 2,
          totalRooms: createdRooms.length,
          totalBeds: createdBeds.length,
          occupiedBeds: createdBeds.filter((b) => b.status === 'OCCUPIED').length,
          vacantBeds: createdBeds.filter((b) => b.status === 'VACANT').length,
          maintenanceBeds: 0,
          occupancyPercentage: 0,
          totalResidents: 1,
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
        return jsonResponse({
          id: 'op-1',
          userId: 'owner-1',
          businessName: 'Skyline Living PG',
          kycVerified: true,
        });
      }
      if (url.includes('/properties/search')) {
        return jsonResponse({
          items: [
            {
              id: 'prop-1',
              ownerId: 'owner-1',
              name: 'Alpha PG',
              propertyType: 'CO_LIVING',
              addressLine1: '1st Main',
              city: 'Bengaluru',
              state: 'Karnataka',
              postalCode: '560001',
              emergencyContact: '+919800000001',
              defaultBillingDay: 5,
              gracePeriodDays: 3,
              lateFeeAmount: 250,
              active: true,
            },
            {
              id: 'prop-2',
              ownerId: 'owner-1',
              name: 'Beta Annex PG',
              propertyType: 'WOMENS_PG',
              addressLine1: '2nd Cross',
              city: 'Bengaluru',
              state: 'Karnataka',
              postalCode: '560002',
              emergencyContact: '+919800000001',
              defaultBillingDay: 5,
              gracePeriodDays: 3,
              lateFeeAmount: 250,
              active: true,
            },
          ],
          page: 0,
          size: 12,
          totalElements: 2,
          totalPages: 1,
          hasNext: false,
          hasPrevious: false,
        });
      }
      if (url.includes('/residents/search')) {
        return jsonResponse({
          items: [
            {
              id: 'rp-1',
              userId: 'res-user-1',
              ownerId: 'owner-1',
              fullName: 'Preethi Reddy',
              email: null,
              phone: '+919811112222',
              kycVerified: true,
            },
          ],
          page: 0,
          size: 12,
          totalElements: 1,
          totalPages: 1,
          hasNext: false,
          hasPrevious: false,
        });
      }
      if (url.includes('/rooms/beds') && method === 'GET') {
        return jsonResponse(createdBeds);
      }
      if (url.includes('/rooms/search')) {
        const match = url.match(/[?&]propertyId=([^&]+)/);
        const propFilter = match ? decodeURIComponent(match[1]) : null;
        const filtered = propFilter
          ? createdRooms.filter((r) => r.propertyId === propFilter)
          : createdRooms;
        return jsonResponse({
          items: filtered,
          page: 0,
          size: 12,
          totalElements: filtered.length,
          totalPages: 1,
          hasNext: false,
          hasPrevious: false,
        });
      }
      if (url.endsWith('/rooms') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const newRoom = {
          id: 'room-101',
          ownerId: 'owner-1',
          propertyId: body.propertyId,
          roomNumber: body.roomNumber,
          floorNumber: body.floorNumber,
          sharingType: body.sharingType,
          baseMonthlyRent: body.baseMonthlyRent,
          hasAttachedBathroom: true,
          hasBalcony: false,
          active: true,
          totalBeds: 0,
          occupiedBeds: 0,
          vacantBeds: 0,
          maintenanceBeds: 0,
          occupancyPercentage: 0,
          beds: [],
        };
        createdRooms = [newRoom, ...createdRooms];
        return jsonResponse(newRoom, 201);
      }
      if (url.endsWith('/rooms/room-101/beds') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const newBed = {
          id: 'bed-101-a',
          ownerId: 'owner-1',
          propertyId: createdRooms[0]?.propertyId ?? 'prop-1',
          roomId: 'room-101',
          bedCode: body.bedCode,
          status: 'VACANT' as const,
        };
        createdBeds = [newBed];
        createdRooms = createdRooms.map((r) =>
          r.id === 'room-101'
            ? { ...r, totalBeds: 1, vacantBeds: 1, beds: [newBed] }
            : r
        );
        return jsonResponse(newBed, 201);
      }
      if (url.endsWith('/bookings') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        createdBeds = createdBeds.map((b) =>
          b.id === body.bedId ? { ...b, status: 'OCCUPIED' as const } : b
        );
        return jsonResponse(
          {
            id: 'booking-1',
            ownerId: 'owner-1',
            propertyId: 'prop-1',
            roomId: 'room-101',
            bedId: body.bedId,
            residentId: body.residentId,
            checkInDate: body.checkInDate,
            agreedMonthlyRent: body.agreedMonthlyRent,
            securityDepositAmount: body.securityDepositAmount,
            depositStatus: body.depositStatus,
            status: 'ACTIVE',
          },
          201
        );
      }
      return jsonResponse({
        items: [],
        page: 0,
        size: 12,
        totalElements: 0,
        totalPages: 0,
        hasNext: false,
        hasPrevious: false,
      });
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const navigationRef = createNavigationContainerRef<OwnerStackParamList>();
    const screen = render(
      <AuthProvider>
        <PortalDataProvider>
          <NavigationContainer ref={navigationRef}>
            <OwnerNavigator />
          </NavigationContainer>
        </PortalDataProvider>
      </AuthProvider>
    );

    // 1. Dashboard shortcut still navigates to RoomsBeds
    expect(await screen.findByText('Skyline Living PG')).toBeTruthy();
    fireEvent.press(screen.getByText('Rooms & Beds'));
    expect(await screen.findByText('Rooms & Beds (Floor-Wise)')).toBeTruthy();

    await act(async () => {
      navigationRef.goBack();
    });

    // 2. Properties tab -> tap "Rooms & Beds" on second property card (prop-2)
    fireEvent.press(screen.getByText('Properties'));
    expect(await screen.findByText('Beta Annex PG')).toBeTruthy();
    fireEvent.press(screen.getByTestId('property-rooms-beds-prop-2'));

    expect(await screen.findByText('Rooms & Beds (Floor-Wise)')).toBeTruthy();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/rooms/search?propertyId=prop-2&page=0&size=12'),
        expect.anything()
      );
    });

    await act(async () => {
      navigationRef.goBack();
    });

    // 3. Residents tab -> no vacant beds -> shows "Add Rooms & Beds" and verified resident
    fireEvent.press(screen.getByText('Residents'));
    expect(await screen.findByText('Preethi Reddy')).toBeTruthy();
    expect(screen.getByText('KYC VERIFIED')).toBeTruthy();
    expect(screen.getByTestId('residents-add-rooms-beds-button')).toBeTruthy();

    // Tapping "Assign Bed" also offers "Add Rooms & Beds" when no vacant beds exist
    fireEvent.press(screen.getByText('Assign Bed'));
    expect(screen.getByTestId('assign-bed-add-rooms-button')).toBeTruthy();
    fireEvent.press(screen.getByTestId('assign-bed-add-rooms-button'));

    // 4. Create room + add vacant bed on RoomsBeds screen using selected property ID (prop-1)
    expect(await screen.findByText('Rooms & Beds (Floor-Wise)')).toBeTruthy();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/rooms/search?propertyId=prop-1&page=0&size=12'),
        expect.anything()
      );
    });

    fireEvent.press(screen.getAllByText('Add Room')[0]);
    fireEvent.changeText(screen.getByTestId('room-number-input'), '101');
    fireEvent.press(screen.getByTestId('create-room-button'));

    expect(await screen.findByText('Room 101 - Floor 1')).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText('101-A'), '101-A');
    fireEvent.press(screen.getByText('Add Bed'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/rooms/room-101/beds'),
        expect.objectContaining({ method: 'POST' })
      );
    });

    // 5. Returning from RoomsBeds refreshes available beds & resident data -> enables Check-In
    await act(async () => {
      navigationRef.goBack();
    });

    expect(await screen.findByText('101-A')).toBeTruthy();
    fireEvent.press(screen.getByText('Confirm Check-In'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/bookings'),
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"residentId":"res-user-1"'),
        })
      );
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/bookings'),
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"bedId":"bed-101-a"'),
        })
      );
    });
  });
});
