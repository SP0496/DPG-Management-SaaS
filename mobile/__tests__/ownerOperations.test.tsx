import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { randomUUID } from 'expo-crypto';
import { pgApi } from '../src/api/pgApi';
import { OwnerComplaintsScreen } from '../src/screens/owner/OwnerComplaintsScreen';
import { OwnerPaymentsScreen } from '../src/screens/owner/OwnerPaymentsScreen';
import { ReportsScreen } from '../src/screens/owner/ReportsScreen';

const property = {id: 'p', name: 'Property'};
const mockPortal = {
  selectedProperty: property, ownerProperties: [property],
  dashboardStats: {activeBookings: 2, occupancyPercentage: 50},
  invoices: [{id: 'inv', invoiceNumber: 'INV-1', status: 'OVERDUE', balanceDue: 10.25,
    residentId: 'tenant', billingMonth: '2026-01-01'}],
  invoicesMeta:{hasNext:false}, payments: [], residents: [], bookings: [], rooms: [], ownerBeds: [], paymentsMeta: {},
  paymentSubmissions: [], rentLedger: [], recordPayment: jest.fn(),
  announcements: [], announcementsMeta: {},
  complaints: [{id: 'ticket', status: 'OPEN', priority: 'URGENT', title: 'Leak',
    category: 'PLUMBING', description: 'Tap is dripping'}],
  complaintsMeta: {totalElements: 1, hasNext: false}, updateComplaintStatus: jest.fn(),
};
jest.mock('../src/context/PortalDataContext', () => ({usePortalData: () => mockPortal}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({goBack: jest.fn()}), useRoute: () => ({}), useFocusEffect: jest.fn(),
}));
jest.mock('../src/api/pgApi', () => ({pgApi: {getRentLedger: jest.fn(), searchInvoices: jest.fn()}}));
jest.mock('expo-crypto', () => ({randomUUID: jest.fn(() => 'retry-key')}));

function mount(content: React.ReactNode) {
  return render(
    <SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:320,height:720},insets:{top:0,bottom:0,left:0,right:0}}}>
      {content}
    </SafeAreaProvider>
  );
}

it('validates the open balance and retains the operation key after a failed payment', async () => {
  mockPortal.recordPayment.mockRejectedValueOnce(new Error('Payment unavailable')).mockResolvedValueOnce({});
  const screen = mount(<OwnerPaymentsScreen />);
  fireEvent.press(screen.getByText('INV-1'));
  const amount = screen.getByLabelText('Amount Received (₹) *');
  const save = () => fireEvent.press(screen.getByRole('button', {name:'Record Payment'}));
  fireEvent.changeText(amount, '10.26');
  save();
  await screen.findByRole('alert');
  expect(mockPortal.recordPayment).not.toHaveBeenCalled();
  fireEvent.changeText(amount, '10.25');
  save();
  await screen.findByText('Payment unavailable');
  save();
  await screen.findByText('Payment recorded and invoice balance updated.');
  expect(mockPortal.recordPayment).toHaveBeenCalledTimes(2);
  expect(randomUUID).toHaveBeenCalledTimes(1);
  expect(mockPortal.recordPayment.mock.calls[0][0]).toMatchObject({amount:10.25, invoiceId:'inv', idempotencyKey:'retry-key'});
  expect(mockPortal.recordPayment.mock.calls[1][0]).toEqual(mockPortal.recordPayment.mock.calls[0][0]);
});

it('keeps complaint resolution gated on notes and displays a failed status update', async () => {
  mockPortal.updateComplaintStatus.mockRejectedValueOnce(new Error('Ticket unavailable'));
  const screen = mount(<OwnerComplaintsScreen />);
  fireEvent.press(screen.getByText('Leak'));
  expect(screen.getByText('Status Timeline')).toBeTruthy();
  fireEvent.press(screen.getByText('Resolve'));
  expect(mockPortal.updateComplaintStatus).not.toHaveBeenCalled();
  fireEvent.changeText(screen.getByLabelText('Owner Update / Resolution Notes'), 'Tap repaired');
  fireEvent.press(screen.getByText('Resolve'));
  expect(await screen.findByText('Ticket unavailable')).toBeTruthy();
  expect(mockPortal.updateComplaintStatus).toHaveBeenCalledWith('ticket','RESOLVED','Tap repaired');
});

it('retries reports and includes only confirmed collections at the selected property', async () => {
  const entry = {propertyId:'p', paymentDate:new Date().toISOString(), status:'CONFIRMED', amountPaise:23456};
  (pgApi.getRentLedger as jest.Mock).mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce([
    entry, {...entry,propertyId:'other'}, {...entry,status:'REJECTED'},
  ]);
  const screen = mount(<ReportsScreen />);
  fireEvent.press(await screen.findByText('Retry'));
  expect(await screen.findByText('₹234.56')).toBeTruthy();
  expect(pgApi.getRentLedger).toHaveBeenCalledWith({propertyId:'p', status:'CONFIRMED'});
  expect(screen.getByText('Admissions')).toBeTruthy();
  expect(screen.getByText('Exits')).toBeTruthy();
  fireEvent.press(screen.getByText('Occupancy'));
  expect(screen.getByText('50.0%')).toBeTruthy();
  await waitFor(() => expect(screen.queryByText('Monthly Rent Collected')).toBeNull());
});

it('finds later invoices without replacing the shared invoice page', async () => {
  const first = mockPortal.invoices[0];
  const second = {...first, id:'second', invoiceNumber:'INV-2'};
  mockPortal.invoicesMeta.hasNext = true;
  (pgApi.searchInvoices as jest.Mock).mockResolvedValueOnce({items:[first],page:0,totalPages:2,hasNext:true})
    .mockResolvedValueOnce({items:[first,second],page:1,totalPages:2,hasNext:false});
  try {
    const screen = mount(<OwnerPaymentsScreen />);
    expect(await screen.findByText('INV-2')).toBeTruthy();
    expect(screen.getAllByText('INV-1')).toHaveLength(1);
    fireEvent.changeText(screen.getByLabelText('Search payments'), 'INV-2');
    expect(screen.queryByText('INV-1')).toBeNull();
    fireEvent.press(screen.getByText('INV-2'));
    expect(screen.getByText('Select Tenant *')).toBeTruthy();
    expect(mockPortal.invoices).toHaveLength(1);
    expect(pgApi.searchInvoices).toHaveBeenLastCalledWith({propertyId:'p',page:1,size:100});
  } finally {
    mockPortal.invoicesMeta.hasNext = false;
  }
});
