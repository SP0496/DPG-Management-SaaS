import {act, renderHook} from '@testing-library/react-native';
import {PortalDataProvider, usePortalData} from '../src/context/PortalDataContext';
import {pgApi} from '../src/api/pgApi';

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({isAuthenticated: true, user: {id: 'resident', role: 'RESIDENT'}}),
}));
jest.mock('../src/services/fcmNotifications', () => ({
  subscribeForegroundPushUpdates: () => () => {},
}));
jest.mock('../src/api/pgApi', () => ({
  pgApi: {
    getResidentDashboard: () => new Promise(() => {}),
    listNotifications: async () => [{id: 'a', read: false}, {id: 'b', read: false}],
    markAllNotificationsRead: jest.fn(),
    markNotificationRead: async (id: string) => ({id, read: true}),
  },
}));

it('rolls back a failed mark-all without undoing a concurrent successful read', async () => {
  const {result} = renderHook(usePortalData, {wrapper: PortalDataProvider});
  await act(async () => { await result.current.fetchNotifications(); });
  expect(result.current.unreadNotificationsCount).toBe(2);
  let reject!: (error: Error) => void;
  (pgApi.markAllNotificationsRead as jest.Mock).mockReturnValueOnce(
    new Promise((_, fail) => { reject = fail; })
  );
  let pending!: Promise<number>;
  act(() => { pending = result.current.markAllNotificationsRead(); });
  expect(result.current.unreadNotificationsCount).toBe(0);
  await act(async () => { await result.current.markNotificationRead('a'); });
  await act(async () => {
    reject(new Error('offline'));
    await expect(pending).rejects.toThrow('offline');
  });
  expect(result.current.notifications.map(n => n.read)).toEqual([true, false]);
  expect(result.current.unreadNotificationsCount).toBe(1);
});
