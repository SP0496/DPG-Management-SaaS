import React from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { PhoneAuthLayout } from '../src/screens/auth/PhoneAuthLayout';
import { ResidentTabNavigator } from '../src/navigation/ResidentTabNavigator';
import { MyPaymentsScreen } from '../src/screens/resident/MyPaymentsScreen';
import { ResidentHomeScreen } from '../src/screens/resident/ResidentHomeScreen';
import { StayScreen } from '../src/screens/resident/StayScreen';
import { ManagementHeader, ManagementSearch } from '../src/screens/owner/ManagementControls';
import { OwnerWorkspace } from '../src/navigation/OwnerWorkspace';
import { StatCard } from '../src/screens/owner/StatCard';
import { colors } from '../src/screens/resident/TenantUI';
import { pgApi } from '../src/api/pgApi';

const mockStatusBarCalls: Array<{ style?: string; backgroundColor?: string }> = [];

jest.mock('expo-status-bar', () => ({
  StatusBar: jest.fn((props: { style?: string; backgroundColor?: string }) => {
    mockStatusBarCalls.push(props);
    return null;
  }),
}));

const mockPortalData = {
  user: { id: 'res-1', fullName: 'Ananya Verma', phone: '+919811112222', role: 'RESIDENT', active: true },
  assignedRoom: null as Record<string, unknown> | null,
  residentDashboard: null as Record<string, unknown> | null,
  residentProfile: { id: 'rp-1', fullName: 'Ananya Verma', phone: '+919811112222', kycVerified: true },
  bookings: [] as Array<Record<string, unknown>>,
  invoices: [] as Array<Record<string, unknown>>,
  payableInvoices: [] as Array<Record<string, unknown>>,
  invoicesMeta: { page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false },
  payments: [] as Array<Record<string, unknown>>,
  paymentSubmissions: [] as Array<Record<string, unknown>>,
  announcements: [] as Array<Record<string, unknown>>,
  unreadNotificationsCount: 3,
  dashboardStats: { noticeGivenCount: 2 },
  selectedProperty: {
    id: 'prop-1',
    name: 'Sunrise Executive PG Residency',
    addressLine1: '12th Main Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560076',
  },
  ownerProperties: [],
  selectProperty: jest.fn(),
  propertyCatalogLoading: false,
  propertyCatalogError: null,
  refreshAll: jest.fn(),
  refreshing: false,
  loading: false,
  mutating: false,
  fetchInvoices: jest.fn(),
  acceptInvitationCode: jest.fn(),
  giveBookingNotice: jest.fn(),
  loadResidentCheckoutDetails: jest.fn(),
  submitDirectPayment: jest.fn(),
  error: null,
};

jest.mock('../src/context/PortalDataContext', () => ({
  usePortalData: () => mockPortalData,
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u-1', fullName: 'Vikram Mehta', phone: '+919800000001', role: 'OWNER', active: true },
    signOut: jest.fn(),
  }),
}));

jest.mock('../src/screens/resident/ResidentComplaintsScreen', () => ({
  ResidentComplaintsScreen: () => null,
}));
jest.mock('../src/screens/resident/ResidentProfileScreen', () => ({
  ResidentProfileScreen: () => null,
  KycDetails: () => null,
  PersonalInfo: () => null,
}));
jest.mock('../src/screens/resident/MyRoomScreen', () => ({
  MyRoomScreen: () => null,
  PastStays: () => null,
}));

const ASSIGNED_ROOM = {
  bookingId: 'bk-1',
  propertyId: 'prop-1',
  propertyName: 'Sunrise Executive PG',
  propertyAddress: 'Koramangala, Bengaluru',
  roomId: 'rm-1',
  roomNumber: '204',
  floorNumber: 2,
  roomType: 'DOUBLE',
  bedId: 'bd-1',
  bedNumber: '204-A',
  bookingStatus: 'ACTIVE',
  checkInDate: '2026-10-01',
  agreedMonthlyRent: 12000,
  securityDepositAmount: 24000,
};

const OVERDUE_INVOICE = {
  id: 'inv-overdue-1',
  ownerId: 'owner-1',
  propertyId: 'prop-1',
  residentId: 'res-1',
  bookingId: 'bk-1',
  invoiceNumber: 'INV-OCT-001',
  billingMonth: '2026-10-01',
  billingPeriodStart: '2026-10-01',
  billingPeriodEnd: '2026-10-31',
  baseRent: 12000,
  utilityCharges: 0,
  penaltyFee: 250,
  totalAmount: 12250,
  paidAmount: 0,
  balanceDue: 12250,
  currency: 'INR',
  status: 'OVERDUE',
  dueDate: '2026-10-05',
};

const PENDING_SUBMISSION = {
  id: 'sub-pend-1',
  ownerId: 'owner-1',
  propertyId: 'prop-1',
  residentId: 'res-1',
  invoiceId: 'inv-overdue-1',
  invoiceNumber: 'INV-OCT-001',
  billingMonth: '2026-10-01',
  idempotencyKey: 'idem-1',
  paymentMethod: 'UPI_INTENT',
  amountPaise: 1225000,
  amount: 12250,
  currency: 'INR',
  utrReference: '431209876543',
  paymentDate: '2026-10-08',
  status: 'PENDING_VERIFICATION',
  submittedAt: '2026-10-08T10:00:00Z',
  remainingBalancePaise: 1225000,
  remainingBalance: 12250,
  verificationSource: 'OWNER_MANUAL_STATEMENT',
};

const safeMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, bottom: 0, left: 0, right: 0 },
};

describe('Phase 3 QA defects regressions (QA-01, QA-03, QA-04, QA-05)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStatusBarCalls.length = 0;
    mockPortalData.assignedRoom = null;
    mockPortalData.residentDashboard = null;
    mockPortalData.bookings = [];
    mockPortalData.invoices = [];
    mockPortalData.payableInvoices = [];
    mockPortalData.payments = [];
    mockPortalData.paymentSubmissions = [];
    mockPortalData.announcements = [];
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('QA-01: renders light StatusBar on #635BFF indigo Tenant Home header and dark StatusBar on white header', async () => {
    mockPortalData.assignedRoom = ASSIGNED_ROOM;
    mockPortalData.residentDashboard = {
      profile: mockPortalData.residentProfile,
      assignedRoom: ASSIGNED_ROOM,
      outstandingBalance: 12000,
      overdueInvoicesCount: 0,
      recentAnnouncements: [],
    };

    const indigoScreen = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <NavigationContainer>
          <ResidentTabNavigator />
        </NavigationContainer>
      </SafeAreaProvider>
    );

    await waitFor(() => {
      expect(mockStatusBarCalls.length).toBeGreaterThan(0);
    });
    expect(mockStatusBarCalls[mockStatusBarCalls.length - 1]).toMatchObject({
      style: 'light',
      backgroundColor: colors.primary,
    });
    indigoScreen.unmount();

    mockStatusBarCalls.length = 0;
    mockPortalData.assignedRoom = null;
    mockPortalData.residentDashboard = {
      profile: mockPortalData.residentProfile,
      assignedRoom: null,
      outstandingBalance: 0,
      overdueInvoicesCount: 0,
      recentAnnouncements: [],
    };

    render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <NavigationContainer>
          <ResidentTabNavigator />
        </NavigationContainer>
      </SafeAreaProvider>
    );

    await waitFor(() => {
      expect(mockStatusBarCalls.length).toBeGreaterThan(0);
    });
    expect(mockStatusBarCalls[mockStatusBarCalls.length - 1]).toMatchObject({
      style: 'dark',
      backgroundColor: '#fff',
    });
  });

  it('QA-05: renders white-wordmark auth logo directly on indigo Owner and Tenant masthead headers (no white washout pill)', () => {
    const ownerScreen = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <PhoneAuthLayout title="Welcome Back" subtitle="Sign in">
          <Text>Mobile Number</Text>
        </PhoneAuthLayout>
      </SafeAreaProvider>
    );
    const ownerLogoStyle = StyleSheet.flatten(ownerScreen.getByTestId('auth-logo-frame').props.style);
    expect(ownerLogoStyle).toMatchObject({
      maxWidth: 220,
      aspectRatio: 4,
    });
    expect(ownerLogoStyle.backgroundColor).toBeUndefined();
    expect(ownerScreen.getByTestId('login-brand-logo').props.accessibilityLabel).toBe('GrihaSutra');
    expect(StatusBar).toHaveBeenCalledWith(expect.objectContaining({ style: 'light' }), undefined);
    ownerScreen.unmount();

    const mastheadScreen = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <PhoneAuthLayout tenant tenantMasthead title="Welcome Back" subtitle="Sign in">
          <Text>Mobile Number</Text>
        </PhoneAuthLayout>
      </SafeAreaProvider>
    );
    expect(StyleSheet.flatten(mastheadScreen.getByTestId('auth-logo-frame').props.style).backgroundColor).toBeUndefined();
    mastheadScreen.unmount();

    const lightTenantScreen = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <PhoneAuthLayout tenant title="Welcome Back" subtitle="Sign in">
          <Text>Mobile Number</Text>
        </PhoneAuthLayout>
      </SafeAreaProvider>
    );
    expect(StyleSheet.flatten(lightTenantScreen.getByTestId('auth-logo-frame').props.style).backgroundColor).toBeUndefined();
  });

  it('QA-03: shows amber Verification Pending badge when overdue invoice has PENDING_VERIFICATION submission, and OVERDUE otherwise', () => {
    mockPortalData.assignedRoom = ASSIGNED_ROOM;
    mockPortalData.invoices = [OVERDUE_INVOICE];
    mockPortalData.payableInvoices = [OVERDUE_INVOICE];
    mockPortalData.residentDashboard = {
      profile: mockPortalData.residentProfile,
      assignedRoom: ASSIGNED_ROOM,
      outstandingBalance: 12250,
      overdueInvoicesCount: 1,
      recentAnnouncements: [],
    };
    mockPortalData.paymentSubmissions = [PENDING_SUBMISSION];

    const paymentsPending = render(
      <NavigationContainer>
        <MyPaymentsScreen />
      </NavigationContainer>
    );
    expect(paymentsPending.getByTestId('rent-payment-status-label').props.children).toBe('Verification Pending');
    expect(StyleSheet.flatten(paymentsPending.getByTestId('rent-payment-status-label').props.style).color).toBe(colors.warning);
    expect(paymentsPending.getByText(/Payment under review/)).toBeTruthy();
    expect(paymentsPending.queryByTestId('pay-rent-button')).toBeNull();
    paymentsPending.unmount();

    const homePending = render(
      <NavigationContainer>
        <ResidentHomeScreen />
      </NavigationContainer>
    );
    expect(homePending.getByText('Verification Pending')).toBeTruthy();
    expect(StyleSheet.flatten(homePending.getByText('Verification Pending').props.style).color).toBe(colors.warning);
    homePending.unmount();

    mockPortalData.paymentSubmissions = [];
    const paymentsOverdue = render(
      <NavigationContainer>
        <MyPaymentsScreen />
      </NavigationContainer>
    );
    expect(paymentsOverdue.getByTestId('rent-payment-status-label').props.children).toBe('OVERDUE');
    expect(StyleSheet.flatten(paymentsOverdue.getByTestId('rent-payment-status-label').props.style).color).toBe('#991B1B');
    expect(paymentsOverdue.getByTestId('pay-rent-button')).toBeTruthy();
  });

  it('QA-04 / P7-06: stacks Past Stay Summary property title and Completed Stay badge at 320/1.5', async () => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 320, height: 720, scale: 3, fontScale: 1.5 });
    mockPortalData.bookings = [
      {
        id: 'bk-past-1',
        status: 'CHECKED_OUT',
        checkInDate: '2026-01-01',
        actualCheckOutDate: '2026-09-30',
        depositStatus: 'REFUNDED',
        agreedMonthlyRent: 12000,
      },
    ];
    jest.spyOn(pgApi, 'getStay').mockResolvedValue({
      bookingId: 'bk-past-1',
      depositPaise: 2400000,
      refundableDepositPaise: 2400000,
      refundPaise: 2400000,
      joiningRentPaise: 1200000,
      includeJoiningDay: true,
      additionalDuePaise: 0,
      deductions: [],
      settled: true,
      accommodation: {
        propertyName: 'Sunrise Executive PG',
        roomNumber: '204',
        bedCode: '204-A',
        noticePeriodDays: 30,
        noticeDeadlineDay: 5,
      },
    } as never);

    const screen = render(
      <StayScreen
        route={{ key: 'stay-1', name: 'Stay', params: { bookingId: 'bk-past-1', view: 'History' } } as never}
        navigation={{ push: jest.fn(), navigate: jest.fn(), goBack: jest.fn() } as never}
      />
    );

    const title = await screen.findByText('Sunrise Executive PG');
    const badge = screen.getByText('Completed Stay');
    expect(title).toBeTruthy();
    expect(badge).toBeTruthy();
    // On compact 320/1.5, the accommodation card header stacks vertically (not side-by-side row).
    let cardHeader = title.parent;
    while (cardHeader && !cardHeader.findAll((node: unknown) => node === badge).length) {
      cardHeader = cardHeader.parent;
    }
    expect(cardHeader).toBeTruthy();
    expect(StyleSheet.flatten(cardHeader?.props.style).flexDirection).not.toBe('row');
  });

  it.each([
    [320, 1],
    [320, 1.5],
    [360, 1],
    [360, 1.5],
    [390, 1],
    [430, 1.5],
  ])('QA-04: keeps Owner header, search, and StatCard layout safe at %i/%s', (width, fontScale) => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 844, scale: 1, fontScale });
    const screen = render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height: 844 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }}>
        <NavigationContainer>
          <OwnerWorkspace route="OwnerDashboard" navigate={jest.fn()}>
            <View>
              <ManagementHeader title="Properties" subtitle="Manage PGs" action="Add Property" onAction={jest.fn()} />
              <ManagementSearch label="Search properties" value="" setValue={jest.fn()} onSearch={jest.fn()} testID="qa-search" />
              <StatCard label="Collected" value="₹1,23,456" caption="This month" iconName="wallet-outline" />
            </View>
          </OwnerWorkspace>
        </NavigationContainer>
      </SafeAreaProvider>
    );

    expect(screen.getByTestId('owner-property-trigger')).toBeTruthy();
    expect(screen.getByTestId('owner-unread-badge')).toBeTruthy();
    const searchInput = screen.getByTestId('qa-search-input');
    let inputWrap = searchInput.parent;
    while (inputWrap && StyleSheet.flatten(inputWrap.props.style)?.minWidth !== 0) {
      inputWrap = inputWrap.parent;
    }
    expect(inputWrap).toBeTruthy();
    expect(StyleSheet.flatten(inputWrap?.props.style)).toMatchObject({ flex: 1, minWidth: 0 });
    expect(screen.getByText('₹1,23,456')).toBeTruthy();
  });
});
