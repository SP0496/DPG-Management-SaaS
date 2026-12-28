import { act, renderHook, waitFor } from '@testing-library/react-native';
import { apiRequest, registerApiAuthHooks } from '../src/api/apiClient';
import { PortalDataProvider, usePortalData } from '../src/context/PortalDataContext';

let mockUser: string | null;
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: !!mockUser,
    user: mockUser ? { id: mockUser, role: 'OWNER' } : null,
  }),
}));
jest.mock('../src/services/fcmNotifications', () => ({
  syncFcmDeviceToken: async () => undefined,
  unregisterFcmDeviceToken: async () => undefined,
  subscribeForegroundPushUpdates: () => () => undefined,
}));

const original = global.fetch;
let release: () => void;
let visits: number;

beforeEach(() => {
  mockUser = 'first';
  visits = 0;
  const held = new Promise<void>((resolve) => { release = resolve; });
  registerApiAuthHooks({
    getAccessToken: () => mockUser,
    getRefreshToken: () => null,
    onTokensRefreshed: jest.fn(),
    onUnauthorizedPermanent: jest.fn(),
  });
  global.fetch = jest.fn(async (url) => {
    const [path, query] = String(url).split('/api/v1').pop()!.split('?');
    const owner = mockUser;
    let items: Array<{ id: string }> = [];
    if (path === '/properties/search') items = [{ id: 'A' }, { id: 'B' }];
    if (path === '/rooms/search') {
      const property = query.includes('propertyId=A') ? 'A' : 'B';
      const version = property === 'A' ? ++visits : 1;
      if (property === 'A' && version === 1) await held;
      items = [{ id: owner + '-' + property + '-' + version }];
    }
    const data = path.endsWith('/search')
      ? { items, totalElements: items.length, page: 0, size: 12, totalPages: 1 }
      : path === '/owners/me' ? { id: owner } : [];
    return { ok: true, status: 200, text: async () => JSON.stringify({ data }) } as Response;
  });
});

afterEach(() => {
  release();
  registerApiAuthHooks(null);
  global.fetch = original;
});

async function start() {
  const view = renderHook(usePortalData, { wrapper: PortalDataProvider });
  await waitFor(() => expect(visits).toBe(1));
  return view;
}

it('keeps B when the previous A request completes late', async () => {
  const { result } = await start();
  await act(async () => result.current.selectProperty('B'));
  await act(async () => release());
  expect(result.current.selectedProperty?.id).toBe('B');
  expect(result.current.rooms.map(r => r.id)).toEqual(['first-B-1']);
});

it('gets fresh rooms on A to B to A while the first A is pending', async () => {
  const { result } = await start();
  await act(async () => result.current.selectProperty('B'));
  expect(result.current.rooms[0].id).toBe('first-B-1');
  await act(async () => result.current.selectProperty('A'));
  await act(async () => release());
  expect(result.current.selectedProperty?.id).toBe('A');
  expect(result.current.rooms.map(r => r.id)).toEqual(['first-A-2']);
});

it('does not let an earlier visit overwrite a same-property refresh', async () => {
  const { result } = await start();
  await act(async () => { void result.current.refreshAll(); });
  await act(async () => release());
  expect(result.current.rooms.map(r => r.id)).toEqual(['first-A-2']);
});

it('keeps portal state empty after logout during a pending read', async () => {
  const { result, rerender } = await start();
  mockUser = null;
  rerender({});
  await act(async () => release());
  expect(result.current.rooms).toEqual([]);
  expect(result.current.ownerProperties).toEqual([]);
});

it('discards pending state when the account changes at the same property', async () => {
  const { result, rerender } = await start();
  mockUser = 'second';
  rerender({});
  await waitFor(() => expect(result.current.rooms[0]?.id).toBe('second-A-2'));
  await act(async () => release());
  expect(result.current.rooms.map(r => r.id)).toEqual(['second-A-2']);
});

it('shares equivalent reads within a visit but separates simultaneous properties', async () => {
  const read = (id: string) => apiRequest<{ items: { id: string }[] }>('/rooms/search?propertyId=' + id);
  const first = read('A');
  const second = read('A');
  expect((await read('B')).items[0].id).toBe('first-B-1');
  release();
  expect((await first).items[0].id).toBe('first-A-1');
  expect(await second).toEqual(await first);
  expect(fetch).toHaveBeenCalledTimes(2);
});
