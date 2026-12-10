import React from 'react';
import { Linking, Share } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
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

function pdfResponse(filename = 'receipt.pdf') {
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

describe('Easebuzz Payment Gateway & Slices Multi-Owner Integration', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction } as never);
    (SecureStore as unknown as { __resetStore: () => void }).__resetStore();
  });

  async function seedSession(role: 'RESIDENT' | 'OWNER') {
    await SecureStore.setItemAsync(
      'pg_management_verified_session_v1',
      JSON.stringify({
        accessToken: `${role.toLowerCase()}-access-token`,
        refreshToken: `${role.toLowerCase()}-refresh-token`,
        user: {
          id: role === 'OWNER' ? 'owner-1' : 'res-u1',
          email: null,
          phone: role === 'OWNER' ? '+919800000001' : '+919822334455',
          fullName: role === 'OWNER' ? 'Vikram Owner' : 'Ananya Verma',
          role,
          active: true,
        },
      })
    );
  }

  it('completes Resident Pay Rent -> Locked Summary -> Method -> UPI Apps -> WebView -> Processing -> Payment Received -> Receipt PDF', async () => {
    await seedSession('RESIDENT');

    jest.spyOn(Linking, 'canOpenURL').mockImplementation(async (url: string) => {
      return url.startsWith('tez://') || url.startsWith('phonepe://');
    });

    let syncCallCount = 0;
    let orderPaid = false;

    const fetchMock = jest.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';

      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          id: 'res-u1',
          email: 'ananya@example.com',
          phone: '+919822334455',
          fullName: 'Ananya Verma',
          role: 'RESIDENT',
          active: true,
        });
      }
      if (url.endsWith('/residents/me/dashboard')) {
        return jsonResponse({
          profile: {
            id: 'rp-1',
            userId: 'res-u1',
            ownerId: 'owner-1',
            fullName: 'Ananya Verma',
            email: 'ananya@example.com',
            phone: '+919822334455',
            kycVerified: true,
          },
          assignedRoom: {
            bookingId: 'bk-1',
            propertyId: 'prop-1',
            propertyName: 'Emerald Gateway PG',
            propertyAddress: 'Koramangala, Bengaluru',
            ownerBusinessName: 'Emerald Hospitality',
            roomId: 'rm-1',
            roomNumber: '201',
            floorNumber: 2,
            roomType: 'SINGLE',
            bedId: 'bd-1',
            bedNumber: '201-A',
            bookingStatus: 'ACTIVE',
            checkInDate: '2026-10-01',
            agreedMonthlyRent: 11000,
            securityDepositAmount: 22000,
            nextDueDate: '2026-12-05',
          },
          outstandingBalance: orderPaid ? 0 : 11500,
          overdueBalance: 0,
          overdueInvoicesCount: 0,
          pendingInvoicesCount: orderPaid ? 0 : 1,
          nextDueDate: orderPaid ? null : '2026-12-05',
          nextDueAmount: orderPaid ? 0 : 11500,
          openComplaintsCount: 0,
          resolvedComplaintsCount: 0,
          activeAnnouncementsCount: 0,
          recentAnnouncements: [],
        });
      }
      if (url.includes('/invoices/search')) {
        return jsonResponse({
          items: [
            {
              id: 'inv-1',
              ownerId: 'owner-1',
              propertyId: 'prop-1',
              residentId: 'res-u1',
              bookingId: 'bk-1',
              invoiceNumber: 'INV-DEC-201',
              billingMonth: '2026-12-01',
              baseRent: 11000,
              utilityCharges: 500,
              penaltyFee: 0,
              totalAmount: 11500,
              paidAmount: orderPaid ? 11500 : 0,
              balanceDue: orderPaid ? 0 : 11500,
              currency: 'INR',
              status: orderPaid ? 'PAID' : 'ISSUED',
              dueDate: '2026-12-05',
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
      if (url.endsWith('/payments/gateway/resident/summary/inv-1')) {
        return jsonResponse({
          invoiceId: 'inv-1',
          invoiceNumber: 'INV-DEC-201',
          billingMonth: '2026-12-01',
          dueDate: '2026-12-05',
          invoiceStatus: 'ISSUED',
          residentName: 'Ananya Verma',
          residentPhone: '+919822334455',
          propertyName: 'Emerald Gateway PG',
          floorNumber: 2,
          roomNumber: '201',
          bedCode: '201-A',
          ownerBusinessName: 'Emerald Hospitality',
          rentAmountPaise: 1100000,
          additionalChargesPaise: 50000,
          penaltyFeePaise: 0,
          totalAmountPaise: 1150000,
          paidAmountPaise: 0,
          outstandingAmountPaise: 1150000,
          rentAmount: 11000,
          additionalCharges: 500,
          penaltyFee: 0,
          totalAmount: 11500,
          paidAmount: 0,
          outstandingAmount: 11500,
          currency: 'INR',
          items: [],
          provider: 'EASEBUZZ',
          gatewayConfigured: true,
          slicesMarketplaceEnabled: true,
          ownerSplitConfigured: true,
          seamlessUpiEnabled: false,
          supportedMethods: ['UPI', 'DEBIT_CARD', 'CREDIT_CARD', 'NET_BANKING'],
          paymentReferenceHint: 'INV-DEC-201',
        });
      }
      if (url.endsWith('/payments/gateway/orders') && method === 'POST') {
        return jsonResponse(
          {
            id: 'ord-1',
            ownerId: 'owner-1',
            propertyId: 'prop-1',
            bookingId: 'bk-1',
            residentId: 'res-u1',
            invoiceId: 'inv-1',
            propertyName: 'Emerald Gateway PG',
            roomNumber: '201',
            bedCode: '201-A',
            residentName: 'Ananya Verma',
            invoiceNumber: 'INV-DEC-201',
            idempotencyKey: 'idem-1',
            merchantTxnId: 'SLTXN001',
            provider: 'EASEBUZZ',
            selectedMethod: 'UPI',
            upiApp: 'GPAY',
            amountPaise: 1150000,
            amount: 11500,
            currency: 'INR',
            refundedAmountPaise: 0,
            refundedAmount: 0,
            status: 'PENDING',
            settlementStatus: 'PENDING',
            checkoutUrl: 'https://testpay.easebuzz.in/pay/ACCESS123',
            createdAt: '2026-12-10T10:00:00Z',
            updatedAt: '2026-12-10T10:00:00Z',
          },
          201
        );
      }
      if (url.endsWith('/payments/gateway/orders/ord-1/return') && method === 'POST') {
        return jsonResponse({
          id: 'ord-1',
          ownerId: 'owner-1',
          propertyId: 'prop-1',
          bookingId: 'bk-1',
          residentId: 'res-u1',
          invoiceId: 'inv-1',
          propertyName: 'Emerald Gateway PG',
          roomNumber: '201',
          bedCode: '201-A',
          residentName: 'Ananya Verma',
          invoiceNumber: 'INV-DEC-201',
          idempotencyKey: 'idem-1',
          merchantTxnId: 'SLTXN001',
          provider: 'EASEBUZZ',
          selectedMethod: 'UPI',
          amountPaise: 1150000,
          amount: 11500,
          currency: 'INR',
          refundedAmountPaise: 0,
          refundedAmount: 0,
          status: 'PROCESSING',
          settlementStatus: 'PENDING',
          createdAt: '2026-12-10T10:00:00Z',
          updatedAt: '2026-12-10T10:00:05Z',
        });
      }
      if (url.endsWith('/payments/gateway/orders/ord-1/sync') && method === 'POST') {
        syncCallCount += 1;
        if (syncCallCount === 1) {
          return jsonResponse({
            id: 'ord-1',
            ownerId: 'owner-1',
            propertyId: 'prop-1',
            bookingId: 'bk-1',
            residentId: 'res-u1',
            invoiceId: 'inv-1',
            propertyName: 'Emerald Gateway PG',
            roomNumber: '201',
            bedCode: '201-A',
            residentName: 'Ananya Verma',
            invoiceNumber: 'INV-DEC-201',
            idempotencyKey: 'idem-1',
            merchantTxnId: 'SLTXN001',
            provider: 'EASEBUZZ',
            selectedMethod: 'UPI',
            amountPaise: 1150000,
            amount: 11500,
            currency: 'INR',
            refundedAmountPaise: 0,
            refundedAmount: 0,
            status: 'PROCESSING',
            settlementStatus: 'PENDING',
            createdAt: '2026-12-10T10:00:00Z',
            updatedAt: '2026-12-10T10:00:05Z',
          });
        }
        orderPaid = true;
        return jsonResponse({
          id: 'ord-1',
          ownerId: 'owner-1',
          propertyId: 'prop-1',
          bookingId: 'bk-1',
          residentId: 'res-u1',
          invoiceId: 'inv-1',
          paymentId: 'pay-gw-1',
          propertyName: 'Emerald Gateway PG',
          roomNumber: '201',
          bedCode: '201-A',
          residentName: 'Ananya Verma',
          invoiceNumber: 'INV-DEC-201',
          idempotencyKey: 'idem-1',
          merchantTxnId: 'SLTXN001',
          provider: 'EASEBUZZ',
          providerPaymentId: 'EBZ_TXN_999',
          bankRefNum: 'UTR44556677',
          selectedMethod: 'UPI',
          amountPaise: 1150000,
          amount: 11500,
          currency: 'INR',
          refundedAmountPaise: 0,
          refundedAmount: 0,
          status: 'SUCCESS',
          settlementStatus: 'PENDING',
          receiptNumber: 'RCPT-GW-001',
          paidAt: '2026-12-10T10:00:10Z',
          createdAt: '2026-12-10T10:00:00Z',
          updatedAt: '2026-12-10T10:00:10Z',
        });
      }
      if (url.endsWith('/payments/gateway/orders/ord-1/receipt')) {
        return jsonResponse({
          receiptNumber: 'RCPT-GW-001',
          paymentId: 'pay-gw-1',
          invoiceId: 'inv-1',
          invoiceNumber: 'INV-DEC-201',
          billingMonth: '2026-12-01',
          propertyName: 'Emerald Gateway PG',
          propertyAddress: 'Koramangala, Bengaluru',
          roomNumber: '201',
          bedNumber: '201-A',
          ownerBusinessName: 'Emerald Hospitality',
          ownerPhone: '+919800000001',
          residentName: 'Ananya Verma',
          residentPhone: '+919822334455',
          paymentMethod: 'UPI_GATEWAY',
          amount: 11500,
          currency: 'INR',
          referenceNumber: 'UTR44556677',
          status: 'COMPLETED',
          paidAt: '2026-12-10T10:00:10Z',
        });
      }
      if (url.includes('/payments/gateway/orders/ord-1/invoice/pdf')) {
        return pdfResponse('GrihaSutra_Invoice_INV-DEC-201.pdf');
      }
      if (url.includes('/payments/gateway/orders/ord-1/receipt/pdf')) {
        return pdfResponse('GrihaSutra_Receipt_RCPT-GW-001.pdf');
      }
      if (url.endsWith('/payments/gateway/orders')) {
        return jsonResponse([]);
      }
      if (url.endsWith('/payments/submissions')) {
        return jsonResponse([]);
      }
      if (url.endsWith('/notifications') || url.endsWith('/food-menu') || url.endsWith('/bookings/rent-revisions')) {
        return jsonResponse([]);
      }
      return jsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const screen = render(<App />);

    // 1. Navigate to My Rent / Payments: before payment, invoice/receipt PDF actions MUST NOT exist
    expect(await screen.findByText('Ananya Verma', {}, { timeout: 5000 })).toBeTruthy();
    fireEvent.press(screen.getByText('Payments'));
    expect(await screen.findByTestId('pay-rent-button', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByTestId('summary-billing-period')).toBeTruthy();
    expect(screen.getByTestId('rent-payment-status-label')).toBeTruthy();
    expect(screen.queryByTestId('view-invoice-pdf-inv-1')).toBeNull();
    expect(screen.queryByTestId('download-invoice-pdf-inv-1')).toBeNull();
    expect(screen.queryByTestId('view-receipt-pdf-inv-1')).toBeNull();
    expect(screen.queryByTestId('download-receipt-pdf-inv-1')).toBeNull();
    fireEvent.press(screen.getByTestId('pay-rent-button'));

    // 2. Locked Payment Summary screen (Step A)
    expect(await screen.findByTestId('summary-resident-name', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByTestId('summary-property-name').props.children).toBe('Emerald Gateway PG');
    fireEvent.press(screen.getByTestId('proceed-to-payment-method-button'));

    // 3. Payment Method selection (Step B: UPI, Debit Card, Credit Card, Net Banking)
    expect(await screen.findByTestId('payment-method-UPI', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByTestId('payment-method-DEBIT_CARD')).toBeTruthy();
    expect(screen.getByTestId('payment-method-CREDIT_CARD')).toBeTruthy();
    expect(screen.getByTestId('payment-method-NET_BANKING')).toBeTruthy();
    fireEvent.press(screen.getByTestId('confirm-payment-method-button'));

    // 4. Installed UPI App detection (Step C: Google Pay & PhonePe detected; Paytm/BHIM absent)
    expect(await screen.findByTestId('upi-app-GPAY', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByTestId('upi-app-PHONEPE')).toBeTruthy();
    expect(screen.queryByTestId('upi-app-PAYTM')).toBeNull();
    fireEvent.press(screen.getByTestId('upi-app-GPAY'));

    // 5. Easebuzz WebView Checkout opens -> cancel/return to verification screen
    expect(await screen.findByTestId('easebuzz-checkout-webview', {}, { timeout: 4000 })).toBeTruthy();
    fireEvent.press(screen.getByTestId('cancel-gateway-checkout-button'));

    // 6. Initially shows Processing Payment (never premature success and NO invoice/receipt buttons), then confirms on backend sync!
    expect(await screen.findByTestId('payment-processing-title', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.queryByTestId('gateway-view-invoice-button')).toBeNull();
    expect(screen.queryByTestId('gateway-download-invoice-button')).toBeNull();
    expect(screen.queryByTestId('gateway-view-receipt-button')).toBeNull();
    expect(screen.queryByTestId('gateway-download-receipt-button')).toBeNull();
    fireEvent.press(screen.getByTestId('check-payment-status-button'));

    expect(await screen.findByTestId('payment-received-title', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText('EBZ_TXN_999')).toBeTruthy();
    expect(screen.getByText('RCPT-GW-001')).toBeTruthy();

    // 7. View Receipt, Download Receipt PDF, View Invoice & Download Invoice PDF
    fireEvent.press(screen.getByTestId('gateway-view-receipt-button'));
    expect(await screen.findByText('OFFICIAL RENT RECEIPT', {}, { timeout: 4000 })).toBeTruthy();
    fireEvent.press(screen.getByText('Close'));

    fireEvent.press(screen.getByTestId('gateway-download-receipt-button'));
    expect(
      await screen.findByText(/Saved receipt PDF .*GrihaSutra_Receipt_RCPT-GW-001\.pdf/i, {}, { timeout: 4000 })
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/payments/gateway/orders/ord-1/receipt/pdf'),
      expect.anything()
    );

    fireEvent.press(screen.getByTestId('gateway-view-invoice-button'));
    expect(
      await screen.findByText(/Opened invoice PDF GrihaSutra_Invoice_INV-DEC-201\.pdf/i, {}, { timeout: 4000 })
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/payments/gateway/orders/ord-1/invoice/pdf?inline=true'),
      expect.anything()
    );

    fireEvent.press(screen.getByTestId('gateway-download-invoice-button'));
    expect(
      await screen.findByText(/Saved invoice PDF .*GrihaSutra_Invoice_INV-DEC-201\.pdf/i, {}, { timeout: 4000 })
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/payments/gateway/orders/ord-1/invoice/pdf'),
      expect.anything()
    );

    fireEvent.press(screen.getByTestId('gateway-share-receipt-button'));
    expect(
      await screen.findByText(/Prepared receipt PDF .* for sharing/i, {}, { timeout: 4000 })
    ).toBeTruthy();

    fireEvent.press(screen.getByTestId('gateway-print-invoice-button'));
    expect(
      await screen.findByText(/Sent invoice PDF .* to Android Print/i, {}, { timeout: 4000 })
    ).toBeTruthy();
  }, 15000);

  it('displays Easebuzz received payments, separate settlement status, and initiates refund in Owner portal', async () => {
    await seedSession('OWNER');
    let refunded = false;

    const fetchMock = jest.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          id: 'owner-1',
          email: null,
          phone: '+919800000001',
          fullName: 'Vikram Owner',
          role: 'OWNER',
          active: true,
        });
      }
      if (url.endsWith('/owners/dashboard')) {
        return jsonResponse({
          totalProperties: 1,
          totalRooms: 4,
          totalBeds: 8,
          occupiedBeds: 6,
          vacantBeds: 2,
          maintenanceBeds: 0,
          occupancyPercentage: 75,
          totalResidents: 6,
          activeBookings: 6,
          noticeGivenCount: 0,
          pendingKycCount: 0,
          openComplaintsCount: 0,
          inProgressComplaintsCount: 0,
          expectedMonthlyRent: 66000,
          collectedThisMonth: refunded ? 0 : 11500,
          pendingRentTotal: refunded ? 11500 : 0,
          overdueRentTotal: 0,
          overdueInvoicesCount: 0,
          pendingInvitationsCount: 0,
          paidResidentsCount: 1,
          pendingResidentsCount: 0,
          pendingVerificationCount: 0,
        });
      }
      if (url.endsWith('/owners/me')) {
        return jsonResponse({
          id: 'op-1',
          userId: 'owner-1',
          businessName: 'Emerald Hospitality',
          gatewayProvider: 'EASEBUZZ',
          gatewayKycStatus: 'APPROVED',
          gatewaySplitLabel: 'owner_emerald',
          gatewaySlicesEnabled: true,
        });
      }
      if (url.endsWith('/owners/me/gateway-status')) {
        return jsonResponse({
          provider: 'EASEBUZZ',
          environment: 'SANDBOX',
          gatewayConfigured: true,
          slicesMarketplaceEnabled: true,
          subMerchantEnabled: true,
          gatewaySplitLabel: 'owner_emerald',
          gatewayKycStatus: 'APPROVED',
          gatewaySlicesEnabled: true,
          prerequisites: [],
        });
      }
      if (url.endsWith('/payments/gateway/orders')) {
        return jsonResponse([
          {
            id: 'ord-own-1',
            ownerId: 'owner-1',
            propertyId: 'prop-1',
            bookingId: 'bk-1',
            residentId: 'res-u1',
            invoiceId: 'inv-1',
            paymentId: 'pay-1',
            propertyName: 'Emerald Gateway PG',
            roomNumber: '201',
            bedCode: '201-A',
            residentName: 'Ananya Verma',
            residentPhone: '+919822334455',
            invoiceNumber: 'INV-DEC-201',
            idempotencyKey: 'idem-own-1',
            merchantTxnId: 'SLTXN901',
            provider: 'EASEBUZZ',
            providerPaymentId: 'EBZ_PAY_901',
            selectedMethod: 'CREDIT_CARD',
            amountPaise: 1150000,
            amount: 11500,
            currency: 'INR',
            refundedAmountPaise: refunded ? 1150000 : 0,
            refundedAmount: refunded ? 11500 : 0,
            status: refunded ? 'REFUNDED' : 'SUCCESS',
            settlementStatus: 'SETTLED',
            settlementReference: 'UTR_SETTLE_901',
            splitLabel: 'owner_emerald',
            receiptNumber: 'RCPT-901',
            paidAt: '2026-12-10T09:00:00Z',
            createdAt: '2026-12-10T08:59:00Z',
            updatedAt: '2026-12-10T09:00:00Z',
          },
        ]);
      }
      if (url.endsWith('/payments/gateway/orders/ord-own-1/refund') && method === 'POST') {
        refunded = true;
        return jsonResponse(
          {
            id: 'ref-1',
            paymentOrderId: 'ord-own-1',
            ownerId: 'owner-1',
            residentId: 'res-u1',
            invoiceId: 'inv-1',
            merchantRefundId: 'RF901',
            providerRefundId: 'EBZ_RF_901',
            amountPaise: 1150000,
            amount: 11500,
            currency: 'INR',
            reason: 'Checkout adjustment',
            status: 'SUCCESS',
            createdAt: '2026-12-10T10:00:00Z',
          },
          201
        );
      }
      if (url.endsWith('/payments/submissions') || url.endsWith('/payments/ledger') || url.endsWith('/notifications') || url.endsWith('/food-menu') || url.endsWith('/bookings/rent-revisions') || url.includes('/rooms/beds') || url.endsWith('/bookings')) {
        return jsonResponse([]);
      }
      return jsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const screen = render(<App />);

    expect(await screen.findByText('Emerald Hospitality', {}, { timeout: 5000 })).toBeTruthy();
    fireEvent.press(screen.getByText('Verify & Ledger'));

    expect(await screen.findByText('Gateway Payments & Settlements (Easebuzz)', {}, { timeout: 4000 })).toBeTruthy();
    expect(await screen.findByText('RECEIVED', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByTestId('gateway-settlement-ord-own-1')).toBeTruthy();

    fireEvent.press(screen.getByTestId('open-refund-ord-own-1'));
    fireEvent.changeText(screen.getByTestId('refund-reason-ord-own-1'), 'Checkout adjustment');
    fireEvent.press(screen.getByTestId('confirm-refund-ord-own-1'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/payments/gateway/orders/ord-own-1/refund'),
        expect.objectContaining({ method: 'POST' })
      );
    });
  }, 15000);

  it('shows NOT BILLED status and disabled Pay Rent explanation when active resident has no generated rent invoice yet, and keeps Pay Rent visible across invoice filters', async () => {
    await seedSession('RESIDENT');

    const fetchMock = jest.fn((url: string) => {
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          id: 'res-u1',
          email: null,
          phone: '+917382718883',
          fullName: 'Preethi Reddy',
          role: 'RESIDENT',
          active: true,
        });
      }
      if (url.endsWith('/residents/me/dashboard')) {
        return jsonResponse({
          profile: {
            id: 'rp-1',
            userId: 'res-u1',
            ownerId: 'owner-1',
            fullName: 'Preethi Reddy',
            phone: '+917382718883',
            kycVerified: true,
          },
          assignedRoom: {
            bookingId: 'bk-1',
            propertyId: 'prop-1',
            propertyName: 'ISHHHHH',
            propertyAddress: 'Bengaluru',
            ownerBusinessName: 'PG Owner',
            roomId: 'rm-1',
            roomNumber: '101',
            floorNumber: 1,
            roomType: 'SINGLE',
            bedId: 'bd-1',
            bedNumber: '101-2',
            bookingStatus: 'ACTIVE',
            checkInDate: '2026-12-09',
            agreedMonthlyRent: 9500,
            securityDepositAmount: 19000,
          },
          outstandingBalance: 0,
          overdueBalance: 0,
          overdueInvoicesCount: 0,
          pendingInvoicesCount: 0,
          nextDueAmount: 9500,
          openComplaintsCount: 0,
          resolvedComplaintsCount: 0,
          activeAnnouncementsCount: 0,
          recentAnnouncements: [],
        });
      }
      if (url.includes('/invoices/search')) {
        return jsonResponse({
          items: [],
          page: 0,
          size: 12,
          totalElements: 0,
          totalPages: 0,
          hasNext: false,
          hasPrevious: false,
        });
      }
      if (url.endsWith('/payments/gateway/orders') || url.endsWith('/payments/submissions') || url.endsWith('/notifications') || url.endsWith('/food-menu') || url.endsWith('/bookings/rent-revisions')) {
        return jsonResponse([]);
      }
      return jsonResponse({ items: [], page: 0, size: 12, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const screen = render(<App />);

    expect(await screen.findByText('Preethi Reddy', {}, { timeout: 5000 })).toBeTruthy();
    fireEvent.press(screen.getByText('Payments'));

    expect(await screen.findByText('NOT BILLED', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByTestId('pay-rent-disabled-button')).toBeTruthy();
    expect(screen.getByTestId('pay-rent-ineligible-note')).toBeTruthy();
  }, 15000);
});
