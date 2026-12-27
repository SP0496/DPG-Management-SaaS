import { apiRequest, registerApiAuthHooks } from '../src/api/apiClient';

const originalFetch = global.fetch;
let token = 'first';
beforeEach(() => {
  token = 'first';
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, status: 200, text: async () => JSON.stringify({data: [1]}),
  });
  registerApiAuthHooks({
    getAccessToken: () => token, getRefreshToken: () => null,
    onTokensRefreshed: jest.fn(), onUnauthorizedPermanent: jest.fn(),
  });
});
afterEach(() => {
  registerApiAuthHooks(null);
  global.fetch = originalFetch;
});

it('shares identical concurrent reads only, without caching settled results', async () => {
  const read = () => apiRequest('/rooms?propertyId=a');
  await expect(Promise.all([read(), read()])).resolves.toEqual([[1], [1]]);
  expect(fetch).toHaveBeenCalledTimes(1);
  await read();
  expect(fetch).toHaveBeenCalledTimes(2);
  (fetch as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  await expect(read()).rejects.toThrow();
  await expect(read()).resolves.toEqual([1]);
});

it('isolates sessions, properties, deadlines and mutations', async () => {
  const read = () => apiRequest('/rooms?propertyId=a');
  const first = read();
  token = 'second';
  const second = read();
  await Promise.all([first, second, apiRequest('/rooms?propertyId=b'),
    apiRequest('/rooms?propertyId=a', {timeoutMs: 1000}),
    apiRequest('/rooms', {method: 'POST'}), apiRequest('/rooms', {method: 'POST'}), read()]);
  expect(fetch).toHaveBeenCalledTimes(7);
});

it('does not share payment, authentication or public reads', async () => {
  for (const path of ['/payments', '/auth/session', '/invoices/search']) {
    await Promise.all([apiRequest(path), apiRequest(path)]);
  }
  await Promise.all([apiRequest('/rooms', {skipAuth: true}), apiRequest('/rooms', {skipAuth: true})]);
  expect(fetch).toHaveBeenCalledTimes(8);
});
