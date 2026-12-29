import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { pgApi } from '../src/api/pgApi';
import { TenantPaymentHistory } from '../src/screens/owner/TenantPaymentHistory';

jest.mock('../src/api/pgApi', () => ({ pgApi: { getRentLedger: jest.fn() } }));

it('retries a failed ledger and opens only confirmed receipts for this tenant, property and invoice', async () => {
  const entry = {
    id: 'a', propertyId: 'p', residentId: 't', invoiceId: 'i', invoiceNumber: 'Rent 1',
    paymentId: 'pay', paymentDate: '2026-02-06', amountPaise: 92505, paymentMethod: 'CASH', status: 'CONFIRMED',
  };
  (pgApi.getRentLedger as jest.Mock).mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce([
    entry,
    {...entry, id: 'b', propertyId: 'other'},
    {...entry, id: 'c', residentId: 'other'},
    {...entry, id: 'd', invoiceId: 'other'},
    {...entry, id: 'e', status: 'PENDING_VERIFICATION', paymentId: null, amountPaise: 100, paymentDate: '2026-02-07'},
  ]);
  const onReceipt = jest.fn();
  const screen = render(<TenantPaymentHistory propertyId="p" residentId="t" invoiceId="i" onReceipt={onReceipt} />);
  expect(screen.getByText('Loading payment history…')).toBeTruthy();
  fireEvent.press(await screen.findByText('Retry'));
  expect(await screen.findByText('₹925.05')).toBeTruthy();
  expect(screen.getAllByText('Rent 1')).toHaveLength(2);
  expect(screen.getAllByText(/^₹/).map(node => node.props.children)).toEqual(['₹1.00', '₹925.05']);
  expect(pgApi.getRentLedger).toHaveBeenLastCalledWith({propertyId: 'p', residentId: 't'});
  fireEvent.press(screen.getByText('Payment Details'));
  expect(onReceipt).toHaveBeenCalledWith('pay');
});
