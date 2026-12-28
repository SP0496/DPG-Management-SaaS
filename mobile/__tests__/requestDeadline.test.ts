import { apiRequest, registerApiAuthHooks } from '../src/api/apiClient';

const original = global.fetch;
const read = (signal?: AbortSignal) => apiRequest<string>('/rooms', { timeoutMs: 50, signal });
const reply = (text: () => Promise<string>, status = 200) =>
  ({ ok: status === 200, status, text }) as Response;
const success = () => reply(async () => '{"data":"ready"}');
let transport: AbortSignal;

function stalled() {
  const text = jest.fn(() => new Promise<string>(() => {}));
  global.fetch = jest.fn(async (_url, init) => {
    transport = init!.signal!;
    return reply(text);
  });
  return text;
}

beforeEach(() => {
  jest.useFakeTimers();
  registerApiAuthHooks({
    getAccessToken: () => 'fixture',
    getRefreshToken: () => null,
    onTokensRefreshed: jest.fn(),
    onUnauthorizedPermanent: jest.fn(),
  });
});

afterEach(() => {
  const timers = jest.getTimerCount();
  jest.useRealTimers();
  registerApiAuthHooks(null);
  global.fetch = original;
  expect(timers).toBe(0);
});

it('cleans up after immediate success', async () => {
  global.fetch = jest.fn(async () => success());
  await expect(read()).resolves.toBe('ready');
});

it('aborts a stalled body exactly at the original deadline', async () => {
  const text = stalled();
  const failed = expect(read()).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/timed out/i) });
  await jest.advanceTimersByTimeAsync(49);
  expect(text).toHaveBeenCalledTimes(1);
  expect(transport.aborted).toBe(false);
  await jest.advanceTimersByTimeAsync(1);
  expect(transport.aborted).toBe(true);
  await failed;
});

it('allows the body to finish just before the deadline', async () => {
  global.fetch = jest.fn(async () => reply(() => new Promise<string>(resolve =>
    setTimeout(() => resolve('{"data":"ready"}'), 49))));
  const request = read();
  await jest.advanceTimersByTimeAsync(49);
  await expect(request).resolves.toBe('ready');
});

it('preserves HTTP errors and their response messages', async () => {
  global.fetch = jest.fn(async () => reply(async () => '{"message":"unavailable"}', 503));
  await expect(read()).rejects.toMatchObject({ status: 503, message: 'unavailable' });
});

it('distinguishes a network error from a timeout', async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
  await expect(read()).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/unable to reach/i) });
});

it('propagates explicit cancellation without cancelling an independent reader', async () => {
  const control = new AbortController();
  const remove = jest.spyOn(control.signal, 'removeEventListener');
  stalled();
  const failed = expect(read(control.signal)).rejects.toThrow(/cancel/i);
  await jest.advanceTimersByTimeAsync(1);
  (global.fetch as jest.Mock).mockResolvedValueOnce(success());
  const other = read();
  control.abort();
  expect(transport.aborted).toBe(true);
  await failed;
  await expect(other).resolves.toBe('ready');
  expect(remove).toHaveBeenCalled();
});

it('does not start an already cancelled request', async () => {
  const control = new AbortController();
  control.abort();
  global.fetch = jest.fn(async () => success());
  await expect(read(control.signal)).rejects.toThrow(/cancel/i);
  expect(fetch).not.toHaveBeenCalled();
});

it('rejects both shared readers and allows a fresh retry', async () => {
  stalled();
  const results = Promise.allSettled([read(), read()]);
  await jest.advanceTimersByTimeAsync(50);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(transport.aborted).toBe(true);
  for (const result of await results) {
    expect(result).toMatchObject({ status: 'rejected', reason: { message: expect.stringMatching(/timed out/i) } });
  }
  (global.fetch as jest.Mock).mockResolvedValueOnce(success());
  await expect(read()).resolves.toBe('ready');
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('also bounds an unauthorized response body when no refresh is available', async () => {
  global.fetch = jest.fn(async (_url, init) => {
    transport = init!.signal!;
    return reply(() => new Promise<string>(() => {}), 401);
  });
  const failed = expect(read()).rejects.toThrow(/timed out/i);
  await jest.advanceTimersByTimeAsync(50);
  expect(transport.aborted).toBe(true);
  await failed;
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('counts header latency against the body budget', async () => {
  global.fetch = jest.fn(async (_url, init) => {
    transport = init!.signal!;
    await new Promise(resolve => setTimeout(resolve, 35));
    return reply(() => new Promise<string>(() => {}));
  });
  const failed = expect(read()).rejects.toThrow(/timed out/i);
  await jest.advanceTimersByTimeAsync(50);
  expect(transport.aborted).toBe(true);
  await failed;
});
