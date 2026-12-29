import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { pgApi } from '../src/api/pgApi';
import { LeavingResidentsScreen } from '../src/screens/owner/LeavingResidentsScreen';
import { currency, joiningQuote, paise } from '../src/screens/owner/money';

const mockPortal = {
  checkoutBooking: jest.fn(), giveBookingNotice: jest.fn(),
  bookings: [{ id: 'stay-1', propertyId: 'p', residentId:'resident-1', checkInDate:'2024-02-14',
    status:'PENDING', depositStatus:'PAID', agreedMonthlyRent:9000 }],
  bookingsMeta: {hasNext:false}, selectedProperty: {id:'p',name:'Property'},
  refreshAll: jest.fn(), refreshing:false, residents:[{userId:'resident-1',fullName:'Resident One'}],
  ownerBeds:[], rooms:[],
};
jest.mock('../src/context/PortalDataContext', () => ({usePortalData: () => mockPortal}));
jest.mock('@react-navigation/native', () => ({useRoute:()=>({})}));
jest.mock('../src/api/pgApi', () => ({pgApi:{ getStay: jest.fn(), activateStay: jest.fn(), reviewNotice: jest.fn(), settleStay: jest.fn(), recordSettlementCredit: jest.fn() }}));

const mount = () => render(
  <SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:390,height:844},insets:{top:0,bottom:0,left:0,right:0}}}>
    <LeavingResidentsScreen />
  </SafeAreaProvider>
);

describe('Owner stay verification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (pgApi.getStay as jest.Mock).mockResolvedValue({bookingId:'stay-1',depositPaise:900000,
      refundableDepositPaise:800000,joiningRentPaise:465517,includeJoiningDay:false,joiningConfirmed:true,deductions:[]});
  });

  it('validates decimal input and rounds only the final calendar-day charge', () => {
    expect(paise('8100.1')).toBe(810010);
    expect(paise('0.001')).toBeNaN();
    expect(paise('4e2')).toBeNaN();
    expect(paise('-50')).toBeNaN();
    expect(currency(810010)).toBe('₹8,100.10');
    expect(joiningQuote('2024-02-14',900000,false)).toEqual({days:15,monthDays:29,amount:465517});
    expect(joiningQuote('2024-02-29',900000,true)?.amount).toBe(31034);
    expect(joiningQuote('2024-02-29',900000,false)?.amount).toBe(0);
    expect(joiningQuote('2026-02-29',900000,true)).toBeNull();
  });

  it('requires independent evidence and owner confirmation before activation', async () => {
    mockPortal.bookings[0].status = 'PENDING';
    const screen = mount();
    fireEvent.press(screen.getByText('Joining'));
    fireEvent.press(screen.getByText('Resident One'));
    expect(await screen.findByText('Payment Pending · ₹13,655.17')).toBeTruthy();
    fireEvent.press(screen.getByText('Confirm Payment & Activate'));
    expect(pgApi.activateStay).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByTestId('owner-stay-reference'), 'receipt-test');
    fireEvent.press(screen.getByText('Confirm Payment & Activate'));
    expect(pgApi.activateStay).not.toHaveBeenCalled();
    fireEvent(screen.getByLabelText('I verified the full amount received.'), 'valueChange', true);
    fireEvent.press(screen.getByText('Confirm Payment & Activate'));
    expect(pgApi.activateStay).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('IMPS'));
    fireEvent.press(screen.getByText('Confirm Payment & Activate'));
    expect(pgApi.activateStay).not.toHaveBeenCalled();
    fireEvent(screen.getByLabelText('I verified the full amount received.'), 'valueChange', true);
    fireEvent.press(screen.getByText('Confirm Payment & Activate'));
    await waitFor(()=>expect(pgApi.activateStay).toHaveBeenCalledWith('stay-1',{reference:'receipt-test', paymentMethod:'IMPS'}));
  });

  it('only records the full verified checkout balance separately from rent', async () => {
    mockPortal.bookings[0].status = 'CHECKED_OUT';
    (pgApi.getStay as jest.Mock).mockResolvedValueOnce({ bookingId: 'stay-1', depositPaise: 1000,
      refundableDepositPaise: 1000, joiningRentPaise: 10000, deductions: [{ reason: 'Repair', amountPaise: 1999 }],
      additionalDuePaise: 999, settled: true, refundPaise: 0 });
    const screen = mount();
    fireEvent.press(screen.getByText('Completed'));
    fireEvent.press(screen.getByText('Resident One'));
    expect(await screen.findByText('Additional Due · ₹9.99')).toBeTruthy();
    fireEvent.press(screen.getByText('Cash'));
    fireEvent.changeText(screen.getByTestId('owner-stay-reference'), 'CASH-1');
    fireEvent.press(screen.getByText('Record Settlement Payment'));
    expect(pgApi.recordSettlementCredit).not.toHaveBeenCalled();
    fireEvent(screen.getByLabelText('I verified the additional amount received.'), 'valueChange', true);
    fireEvent.press(screen.getByText('Record Settlement Payment'));
    await waitFor(() => expect(pgApi.recordSettlementCredit).toHaveBeenCalledWith('stay-1', {
      reference: 'CASH-1', amountPaise: 999, paymentMethod: 'CASH',
    }));
  });

  it('shows stay finances and requires confirmation before sending a removal notice', async () => {
    mockPortal.bookings[0].status = 'ACTIVE';
    mockPortal.giveBookingNotice.mockRejectedValueOnce(new Error('Removal unavailable'));
    const screen = mount();
    fireEvent.press(screen.getByText('Active stays'));
    fireEvent.press(screen.getByText('Resident One'));
    expect(await screen.findByText('Agreed Stay Terms')).toBeTruthy();
    expect(screen.getByText('Tenant Financial Profile')).toBeTruthy();
    fireEvent.press(screen.getByText('Hide Payment History'));
    expect(screen.queryByText('Rent Schedule & History')).toBeNull();
    fireEvent.press(screen.getByText('Payment History'));
    expect(screen.getByText('Rent Schedule & History')).toBeTruthy();
    fireEvent.press(screen.getByText('Deposit'));
    expect(screen.getByText('Security Deposit · PAID')).toBeTruthy();
    fireEvent.press(screen.getByText('Immediate Removal'));
    fireEvent.changeText(screen.getByLabelText('Reason for Removal'), 'Move requested');
    fireEvent.changeText(screen.getByLabelText('Owner Remarks'), 'Date agreed');
    expect(screen.getByText('Tenant Notification Preview')).toBeTruthy();
    fireEvent.press(screen.getByText('Send Removal Notice'));
    expect(mockPortal.giveBookingNotice).not.toHaveBeenCalled();
    fireEvent(screen.getByLabelText('Confirm removal notice'), 'valueChange', true);
    fireEvent.press(screen.getByText('Send Removal Notice'));
    expect(await screen.findByText('Removal unavailable')).toBeTruthy();
    expect(mockPortal.giveBookingNotice).toHaveBeenCalledWith('stay-1', {
      expectedCheckOutDate:new Date(Date.now() + 330 * 60_000).toISOString().slice(0,10),
      notes:'Move requested · Date agreed',
    });
    expect(mockPortal.checkoutBooking).not.toHaveBeenCalled();
  });

  it('requires remarks and confirmation to approve a revised move-out date', async () => {
    const original = mockPortal.bookings;
    const expectedCheckOutDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0,10);
    const revised = new Date(Date.now() + 10 * 86400000).toISOString().slice(0,10);
    const notice = {...original[0], status:'NOTICE_GIVEN', noticeApproved:false, expectedCheckOutDate};
    mockPortal.bookings = [notice];
    (pgApi.reviewNotice as jest.Mock).mockRejectedValueOnce(new Error('Notice unavailable'));
    const screen = mount();
    try {
      fireEvent.press(screen.getByText('Resident One'));
      fireEvent.changeText(await screen.findByLabelText('Move-Out Date (YYYY-MM-DD)'), revised);
      expect(screen.getByText('Originally requested date')).toBeTruthy();
      fireEvent.press(screen.getByText('Restore Requested Date'));
      expect(screen.getByLabelText('Move-Out Date (YYYY-MM-DD)').props.value).toBe(expectedCheckOutDate);
      fireEvent.changeText(screen.getByLabelText('Move-Out Date (YYYY-MM-DD)'), revised);
      const confirm = () => fireEvent(screen.getByLabelText('Confirm the departure date and notice approval.'), 'valueChange', true);
      confirm();
      fireEvent.press(screen.getByText('Approve Revised Date'));
      expect(pgApi.reviewNotice).not.toHaveBeenCalled();
      fireEvent.changeText(screen.getByLabelText('Owner Remarks'), 'Tenant requested a later date');
      confirm();
      fireEvent.press(screen.getByText('Approve Revised Date'));
      expect(await screen.findByText('Notice unavailable')).toBeTruthy();
      expect(pgApi.reviewNotice).toHaveBeenCalledWith('stay-1',{expectedCheckOutDate: revised,notes:'Tenant requested a later date'});
      expect(mockPortal.checkoutBooking).not.toHaveBeenCalled();
    } finally {
      mockPortal.bookings = original;
    }
  });

  it('forecasts the next day only for approved notices and keeps physical availability separate', () => {
    const original = mockPortal.bookings;
    const now = Date.now() + 330 * 60_000;
    const departure = new Date(now).toISOString().slice(0,10);
    const vacancy = new Date(now + 86400000).toISOString().slice(0,10);
    const approved = {...original[0], status:'NOTICE_GIVEN', noticeApproved:true, expectedCheckOutDate:departure};
    const pending = {...approved, id:'stay-2', noticeApproved:false};
    mockPortal.bookings = [approved, pending];
    try {
      const screen = mount();
      fireEvent.press(screen.getByText('View Calendar'));
      if (departure.slice(0,7) !== vacancy.slice(0,7)) fireEvent.press(screen.getByLabelText('Next month'));
      fireEvent.press(screen.getByLabelText(vacancy + ', 1 expected vacancy'));
      expect(screen.getAllByText('Resident One')).toHaveLength(1);
      fireEvent.press(screen.getByText('Room-Level Preview'));
      expect(screen.getByText('+1 bed')).toBeTruthy();
      expect(screen.getByText('Current Availability')).toBeTruthy();
      expect(mockPortal.checkoutBooking).not.toHaveBeenCalled();
    } finally {
      mockPortal.bookings = original;
    }
  });

  it('shows the recorded refund and audit log without offering a second refund', async () => {
    mockPortal.bookings[0].status = 'CHECKED_OUT';
    (pgApi.getStay as jest.Mock).mockResolvedValueOnce({
      bookingId:'stay-1', joiningRentPaise:10000, depositPaise:1000, refundableDepositPaise:1000,
      additionalDuePaise:0, settled:true, refundPaise:975, refundReference:'bank-ref',
      deductions:[{reason:'Meter', amountPaise:25}], ownerInitiated:true,
      history:[{event:'Refund recorded', recordedAt:'2026-01-10T10:30:00Z'}],
    });
    const screen = mount();
    fireEvent.press(screen.getByText('Completed'));
    fireEvent.press(screen.getByText('Resident One'));
    expect(await screen.findByText('Final Settlement Receipt')).toBeTruthy();
    expect(screen.getByText('Refund recorded')).toBeTruthy();
    expect(screen.getByText('Payout Reference · bank-ref')).toBeTruthy();
    expect(screen.getByText('Net Refund · ₹9.75')).toBeTruthy();
    expect(screen.getByText('Refund Paid')).toBeTruthy();
    expect(screen.getAllByText('₹9.75')).toHaveLength(2);
    expect(screen.queryByText('Record Refund')).toBeNull();
  });

  it('keeps an approved departure occupied through inspection and prevents a second checkout', async () => {
    const original = mockPortal.bookings;
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0,10);
    const notice = {...original[0], status:'NOTICE_GIVEN', expectedCheckOutDate:today, noticeApproved:true};
    mockPortal.bookings = [notice];
    (pgApi.getStay as jest.Mock).mockResolvedValueOnce({
      bookingId:notice.id, noticeApproved:true, depositPaise:900000,
      refundableDepositPaise:800000, joiningRentPaise:465517, deductions:[],
    });
    mockPortal.checkoutBooking.mockRejectedValueOnce(new Error('Checkout unavailable'));
    const screen = mount();
    try {
      fireEvent.press(screen.getByText('Resident One'));
      expect(await screen.findByText('Occupied')).toBeTruthy();
      fireEvent.press(screen.getByText('Confirm Physical Checkout'));
      expect(mockPortal.checkoutBooking).not.toHaveBeenCalled();
      for (const label of ['Room and wardrobe inspected', 'Bed, mattress and locker checked',
        'Keys and access cards returned', 'The tenant has left, keys were returned and the room and bed were inspected.']) {
        fireEvent(screen.getByLabelText(label), 'valueChange', true);
      }
      fireEvent.press(screen.getByText('Confirm Physical Checkout'));
      expect(await screen.findByText('Checkout unavailable')).toBeTruthy();
      fireEvent.press(screen.getByText('Confirm Physical Checkout'));
      expect(mockPortal.checkoutBooking).toHaveBeenCalledTimes(1);
      expect(mockPortal.checkoutBooking).toHaveBeenCalledWith('stay-1',{actualCheckOutDate:today,notes:''});
      expect(screen.getByText('Occupied')).toBeTruthy();
      expect(mockPortal.refreshAll).not.toHaveBeenCalled();
    } finally {
      mockPortal.bookings = original;
    }
  });

  it('deducts only from the refundable portion and sends only itemized amounts', async () => {
    mockPortal.bookings[0].status = 'CHECKED_OUT';
    const screen = mount();
    fireEvent.press(screen.getByText('Completed'));
    fireEvent.press(screen.getByText('Resident One'));
    await screen.findByText('Itemized Deductions');
    fireEvent.changeText(screen.getByTestId('owner-deduction-reason'),'Meter reading');
    fireEvent.changeText(screen.getByTestId('owner-deduction-amount'),'100.25');
    fireEvent.press(screen.getByText('Add Deduction Item'));
    expect(screen.getByText('Estimated net refund · ₹7,899.75')).toBeTruthy();
    fireEvent(screen.getByLabelText('I reviewed the deductions and final balance.'),'valueChange',true);
    fireEvent.press(screen.getByText('Record Final Settlement'));
    await waitFor(()=>expect(pgApi.settleStay).toHaveBeenCalledWith('stay-1',{
      deductions:[{reason:'Meter reading',amountPaise:10025}],notes:''
    }));
  });
});
