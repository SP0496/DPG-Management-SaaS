import { configure } from '@testing-library/react-native';
import React from 'react';
import { Dimensions, Platform, StyleSheet } from 'react-native';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Print from 'expo-print';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import App from '../App';

function jsonResponse(data: unknown, status = 200) {
  const payload = { success: true, message: 'OK', data };
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response);
}

function errorResponse(message: string, status = 500) {
  const payload = { success: false, message };
  return Promise.resolve({
    ok: false,
    status,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response);
}

function pdfResponse(filename = 'GrihaSutra_Document.pdf') {
  const bytes = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
  return Promise.resolve({
    ok: true,
    status: 200,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-disposition'
          ? `attachment; filename="${filename}"`
          : 'application/pdf',
    },
    arrayBuffer: async () => bytes.buffer,
  } as unknown as Response);
}

async function seedOwnerSession() {
  await SecureStore.setItemAsync(
    'pg_management_verified_session_v1',
    JSON.stringify({
      accessToken: 'owner-access-token',
      refreshToken: 'owner-refresh-token',
      user: {
        id: 'owner-1',
        email: null,
        phone: '+919800000001',
        fullName: 'Vikram Malhotra',
        role: 'OWNER',
        active: true,
      },
    })
  );
}

// Full Expo navigation trees mount asynchronously on a cold Jest worker.
configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(30000);

describe('Stage 6 Owner Dashboard Telemetry, Billing Status, Documents & Preferences', () => {
  const originalOs = Platform.OS;

  beforeEach(async () => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    (SecureStore as unknown as { __resetStore: () => void }).__resetStore();
    await SecureStore.setItemAsync('pg_app_security_config_v1', JSON.stringify({ hasConfiguredLocalSecurity: true }));
    await seedOwnerSession();
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('renders complete Owner dashboard telemetry, billing run status, upcoming dues, recent payments, documents (View/Download/Share/Print), exceptions, preferences & RentManagement paid-only PDF gating', async () => {
    let prefUpdatedPayload: Record<string, unknown> | null = null;
    let retryCalled = false;

    const fetchMock = jest.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';

      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          id: 'owner-1',
          email: null,
          phone: '+919800000001',
          fullName: 'Vikram Malhotra',
          role: 'OWNER',
          active: true,
        });
      }
      if (url.includes('/owners/dashboard')) {
        return jsonResponse({
          totalProperties: 2,
          totalRooms: 10,
          totalBeds: 20,
          occupiedBeds: 16,
          vacantBeds: 3,
          maintenanceBeds: 1,
          occupancyPercentage: 80.0,
          totalResidents: 16,
          activeBookings: 15,
          noticeGivenCount: 1,
          pendingKycCount: 2,
          openComplaintsCount: 1,
          inProgressComplaintsCount: 0,
          expectedMonthlyRent: 160000,
          collectedThisMonth: 112000,
          pendingRentTotal: 48000,
          overdueRentTotal: 18000,
          overdueInvoicesCount: 2,
          pendingInvitationsCount: 1,
          paidResidentsCount: 11,
          pendingResidentsCount: 5,
          pendingVerificationCount: 1,
          successfulPaymentsCount: 11,
          failedPaymentsCount: 2,
          prolongedPendingPaymentsCount: 1,
          generatedInvoiceDocumentsCount: 11,
          generatedReceiptDocumentsCount: 11,
          exceptionsCount: 2,
          automatedBillingStatus: {
            lastRunAt: '2026-12-10T00:15:02Z',
            triggerSource: 'SCHEDULER',
            status: 'SUCCESS',
            invoicesGeneratedCount: 4,
            lateFeesAppliedCount: 2,
            failureMessage: null,
          },
          upcomingDueDates: [
            {
              invoiceId: 'inv-up-1',
              invoiceNumber: 'INV-2026-UP1',
              residentId: 'res-2',
              residentName: 'Neha Kulkarni',
              propertyName: 'Griha Residency',
              roomNumber: '204',
              dueDate: '2026-12-12',
              amountDue: 12000,
              status: 'UPCOMING',
            },
          ],
          recentPayments: [
            {
              paymentId: 'pay-rec-1',
              orderId: 'ord-rec-1',
              invoiceId: 'inv-paid-1',
              invoiceNumber: 'INV-2026-PD1',
              residentId: 'res-1',
              residentName: 'Arjun Nair',
              propertyName: 'Griha Residency',
              roomNumber: '102',
              amount: 14000,
              paymentMethod: 'UPI_GATEWAY',
              status: 'COMPLETED',
              settlementStatus: 'SETTLED',
              referenceNumber: 'EBZ_TXN_7788',
              timestamp: '2026-12-10T09:30:00Z',
            },
          ],
          recentDocuments: [
            {
              id: 'doc-own-inv-1',
              ownerId: 'owner-1',
              propertyId: 'prop-1',
              residentId: 'res-1',
              invoiceId: 'inv-paid-1',
              paymentId: 'pay-rec-1',
              documentType: 'INVOICE_PDF',
              documentNumber: 'INV-2026-PD1',
              filename: 'GrihaSutra_Invoice_INV-2026-PD1.pdf',
              sha256Checksum: 'abc123sha',
              sizeBytes: 4096,
              generatedAt: '2026-12-10T09:30:05Z',
            },
          ],
          gatewayExceptions: [
            {
              exceptionType: 'PAYMENT_FAILED',
              severity: 'HIGH',
              title: 'Payment Failed (₹12,000)',
              description: 'Kabir Mehta • Ref: SLTXN999 — Bank declined',
              orderId: 'ord-fail-1',
              invoiceId: 'inv-up-1',
              residentId: 'res-3',
              detectedAt: '2026-12-10T08:45:00Z',
            },
          ],
        });
      }
      if (url.endsWith('/owners/me')) {
        return jsonResponse({
          id: 'op-1',
          userId: 'owner-1',
          businessName: 'Griha Hospitality',
        });
      }
      if (url.endsWith('/notifications')) {
        return jsonResponse([
          {
            id: 'notif-1',
            recipientId: 'owner-1',
            ownerId: 'owner-1',
            title: 'Historical payment failed',
            body: 'Payment attempt for Kabir Mehta failed.',
            type: 'PAYMENT',
            targetType: 'OWNER_EXCEPTION_PAYMENT_FAILED',
            pushSent: true,
            read: false,
            createdAt: '2026-12-10T08:45:00Z',
          },
        ]);
      }
      if (url.endsWith('/notifications/unread-count')) {
        return jsonResponse(1);
      }
      if (url.endsWith('/notifications/preferences') && method === 'GET') {
        return jsonResponse({
          userId: 'owner-1',
          dueRemindersEnabled: true,
          overdueRemindersEnabled: true,
          paymentAlertsEnabled: true,
          ownerExceptionAlertsEnabled: true,
          overdueRepeatDays: 7,
        });
      }
      if (url.endsWith('/notifications/preferences') && method === 'PUT') {
        prefUpdatedPayload = JSON.parse(String(init?.body ?? '{}'));
        return jsonResponse({
          userId: 'owner-1',
          dueRemindersEnabled: true,
          overdueRemindersEnabled: true,
          paymentAlertsEnabled: true,
          ownerExceptionAlertsEnabled: false,
          overdueRepeatDays: 7,
          ...prefUpdatedPayload,
        });
      }
      if (url.endsWith('/payments/documents/doc-own-inv-1/pdf?inline=true')) {
        return pdfResponse('GrihaSutra_Invoice_INV-2026-PD1.pdf');
      }
      if (url.endsWith('/payments/documents/doc-own-inv-1/pdf')) {
        return pdfResponse('GrihaSutra_Invoice_INV-2026-PD1.pdf');
      }
      if (url.endsWith('/payments/documents/retry-pending') && method === 'POST') {
        retryCalled = true;
        return jsonResponse({ recoveredCount: 1 });
      }
      if (url.includes('/invoices/search')) {
        return jsonResponse({
          items: [
            {
              id: 'inv-unpaid-9',
              ownerId: 'owner-1',
              propertyId: 'prop-1',
              residentId: 'res-2',
              bookingId: 'bk-2',
              invoiceNumber: 'INV-2026-UNPAID9',
              billingMonth: '2026-12-01',
              baseRent: 12000,
              utilityCharges: 0,
              penaltyFee: 0,
              totalAmount: 12000,
              paidAmount: 0,
              balanceDue: 12000,
              currency: 'INR',
              status: 'ISSUED',
              dueDate: '2026-12-12',
            },
            {
              id: 'inv-paid-1',
              ownerId: 'owner-1',
              propertyId: 'prop-1',
              residentId: 'res-1',
              bookingId: 'bk-1',
              invoiceNumber: 'INV-2026-PD1',
              billingMonth: '2026-12-01',
              baseRent: 14000,
              utilityCharges: 0,
              penaltyFee: 0,
              totalAmount: 14000,
              paidAmount: 14000,
              balanceDue: 0,
              currency: 'INR',
              status: 'PAID',
              dueDate: '2026-12-05',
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
      if (url.endsWith('/payments/documents')) {
        return jsonResponse([]);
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
    const screen = render(<App />);

    // 1. Hero & KPI telemetry
    expect(await screen.findByText('Griha Hospitality')).toBeTruthy();
    expect(screen.getByTestId('owner-expected-rent').props.children).toBe('₹1,60,000');
    expect(screen.getByText('₹1,12,000')).toBeTruthy();
    expect(screen.getByText('₹48,000')).toBeTruthy();
    expect(screen.getByText(/11 \/ 5 tenants/)).toBeTruthy();
    expect(screen.getByText(/11 verified/)).toBeTruthy();
    expect(screen.getByText(/Invoice \/ Receipt PDFs · 11\/11/)).toBeTruthy();

    // 2. Automated Billing Run Status
    expect(screen.getByTestId('automated-billing-status-card')).toBeTruthy();
    expect(screen.getByText(/Trigger: SCHEDULER/)).toBeTruthy();
    expect(screen.getByText('Invoices Created: 4')).toBeTruthy();
    expect(screen.getByText('Late Fees Applied: 2')).toBeTruthy();

    // 3. Exceptions, Upcoming Dues, Recent Payments
    expect(screen.getByTestId('owner-exception-0')).toBeTruthy();
    expect(screen.getByText('Payment Failed (₹12,000)')).toBeTruthy();
    expect(screen.getByTestId('owner-upcoming-due-inv-up-1')).toBeTruthy();
    expect(screen.getByText('Neha Kulkarni • ₹12,000')).toBeTruthy();
    expect(screen.getByTestId('owner-recent-payment-pay-rec-1')).toBeTruthy();
    expect(screen.getByText('Arjun Nair • ₹14,000')).toBeTruthy();

    // 4. Document Actions: View, Download, Share, Print & Retry Pending
    fireEvent.press(screen.getByTestId('owner-doc-download-doc-own-inv-1'));
    expect(
      await screen.findByText(/Saved invoice PDF GrihaSutra_Invoice_INV-2026-PD1\.pdf/i)
    ).toBeTruthy();
    expect(FileSystem.StorageAccessFramework.createFileAsync).toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('owner-doc-view-doc-own-inv-1'));
    expect(
      await screen.findByText(/Opened invoice PDF GrihaSutra_Invoice_INV-2026-PD1\.pdf/i)
    ).toBeTruthy();
    expect(IntentLauncher.startActivityAsync).toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('owner-doc-share-doc-own-inv-1'));
    expect(
      await screen.findByText(/Prepared invoice PDF GrihaSutra_Invoice_INV-2026-PD1\.pdf for sharing/i)
    ).toBeTruthy();
    expect(Sharing.shareAsync).toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('owner-doc-print-doc-own-inv-1'));
    expect(
      await screen.findByText(/Sent invoice PDF GrihaSutra_Invoice_INV-2026-PD1\.pdf to Android Print/i)
    ).toBeTruthy();
    expect(Print.printAsync).toHaveBeenCalled();

    fireEvent.press(screen.getByText('Retry Pending'));
    await waitFor(() => {
      expect(retryCalled).toBe(true);
    });

    // 5. RentManagementScreen: PAID invoice has PDF actions; ISSUED unpaid invoice does NOT
    fireEvent.press(screen.getByTestId('owner-tab-payments'));
    fireEvent.press(await screen.findByText('Rent & dues'));
    expect(await screen.findByText('INV-2026-UNPAID9')).toBeTruthy();
    expect(screen.queryByTestId('owner-invoice-pdf-inv-unpaid-9')).toBeNull();
    expect(screen.queryByTestId('owner-invoice-view-pdf-inv-unpaid-9')).toBeNull();
    expect(screen.getByTestId('owner-invoice-pdf-inv-paid-1')).toBeTruthy();
    expect(screen.getByTestId('owner-invoice-view-pdf-inv-paid-1')).toBeTruthy();

    // 6. OwnerProfileScreen: Automated Notification Preferences switch persists via PUT /notifications/preferences
    fireEvent.press(screen.getByTestId('owner-tab-account'));
    fireEvent.press(await screen.findByText('Account Settings'));
    const excSwitch = await screen.findByTestId('pref-owner-exceptions-switch');
    fireEvent(excSwitch, 'valueChange', false);
    await waitFor(() => {
      expect(prefUpdatedPayload).toEqual({ ownerExceptionAlertsEnabled: false });
    });
  }, 20000);

  it.each([
    {width:432, height:960, scale:2.5, fontScale:1},
    {width:320, height:640, scale:2, fontScale:1},
    {width:320, height:640, scale:2, fontScale:1.5},
  ])('keeps dashboard rows separate, empty states and billing failure at $width dp / $fontScale scale', async size => {
    jest.spyOn(Dimensions, 'get').mockReturnValue(size);
    const fetchMock = jest.fn((url: string) => {
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          id: 'owner-1',
          email: null,
          phone: '+919800000001',
          fullName: 'Vikram Malhotra',
          role: 'OWNER',
          active: true,
        });
      }
      if (url.includes('/owners/dashboard')) {
        return jsonResponse({
          totalProperties: 0,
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
          automatedBillingStatus: {
            lastRunAt: '2026-12-10T00:15:02Z',
            triggerSource: 'STARTUP',
            status: 'FAILED',
            invoicesGeneratedCount: 0,
            lateFeesAppliedCount: 0,
            failureMessage: 'Database connection transient error',
          },
        });
      }
      if (url.endsWith('/owners/me')) {
        return jsonResponse({ id: 'op-1', userId: 'owner-1', businessName: 'Minimal PG' });
      }
      if (url.endsWith('/notifications') || url.endsWith('/payments/documents') || url.endsWith('/payments/submissions')) {
        return jsonResponse([]);
      }
      if (url.endsWith('/notifications/unread-count')) {
        return jsonResponse(0);
      }
      return jsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const screen = render(<App />);

    await screen.findByText('Minimal PG');
    const counts = screen.getByTestId('dashboard-counts');
    const rent = screen.getByTestId('dashboard-rent');
    const shortcuts = screen.getByTestId('dashboard-shortcuts');
    for (const row of [counts, rent, shortcuts]) {
      const style = StyleSheet.flatten(row.props.style);
      expect(style.flexWrap).not.toBe('wrap');
      expect(style.height).toBeUndefined();
      expect(style.flexDirection ?? 'column').toBe(row === shortcuts || size.fontScale === 1 ? 'row' : 'column');
    }
    expect(within(counts).getByText('Occupied Beds')).toBeTruthy();
    expect(within(counts).getByText('Active Tenants')).toBeTruthy();
    expect(within(rent).getByText('Outstanding Rent')).toBeTruthy();
    expect(within(shortcuts).getAllByRole('button')).toHaveLength(3);
    for (const label of ['Add Tenant', 'Add Room', 'Assign Bed']) {
      expect(within(shortcuts).getByText(label).props.numberOfLines).toBeUndefined();
    }
    expect(screen.getByTestId('automated-billing-failure-msg')).toBeTruthy();
    expect(screen.getByText(/Database connection transient error/)).toBeTruthy();
    expect(screen.getByText('No Exceptions Requiring Attention')).toBeTruthy();
    expect(screen.getByText('No Upcoming Rent Dues')).toBeTruthy();
    expect(screen.getByText('No Recent Payments Yet')).toBeTruthy();
    expect(screen.getByText('No Generated PDF Documents Yet')).toBeTruthy();
  });

  it('displays API ErrorBanner and recovers on Retry when dashboard fetch fails initially', async () => {
    let failDashboard = true;
    const fetchMock = jest.fn((url: string) => {
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          id: 'owner-1',
          email: null,
          phone: '+919800000001',
          fullName: 'Vikram Malhotra',
          role: 'OWNER',
          active: true,
        });
      }
      if (url.includes('/owners/dashboard')) {
        if (failDashboard) {
          return errorResponse('Owner telemetry temporarily unavailable', 503);
        }
        return jsonResponse({
          totalProperties: 1,
          totalRooms: 2,
          totalBeds: 4,
          occupiedBeds: 2,
          vacantBeds: 2,
          maintenanceBeds: 0,
          occupancyPercentage: 50,
          totalResidents: 2,
          activeBookings: 2,
          noticeGivenCount: 0,
          pendingKycCount: 0,
          openComplaintsCount: 0,
          inProgressComplaintsCount: 0,
          collectedThisMonth: 10000,
          pendingRentTotal: 0,
          overdueRentTotal: 0,
          overdueInvoicesCount: 0,
          pendingInvitationsCount: 0,
        });
      }
      if (url.endsWith('/owners/me')) {
        return jsonResponse({ id: 'op-1', userId: 'owner-1', businessName: 'Recovered PG' });
      }
      return jsonResponse([]);
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const screen = render(<App />);

    expect(await screen.findByText('Owner telemetry temporarily unavailable')).toBeTruthy();
    failDashboard = false;
    fireEvent.press(screen.getByText('Retry'));
    expect(await screen.findByText('Recovered PG')).toBeTruthy();
    expect(screen.getByText('Automated Billing Enabled')).toBeTruthy();
  });
});
