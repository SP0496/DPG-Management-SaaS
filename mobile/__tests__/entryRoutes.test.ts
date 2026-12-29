import { getStateFromPath } from '@react-navigation/native';
import { authLinking, residentInvitationUrl } from '../src/navigation/residentInvitationLink';
import { subscribeNotificationOpens } from '../src/services/fcmNotifications';

describe('External entry points', () => {
  it('routes invitation links into tenant login without granting access', () => {
    const url = residentInvitationUrl('ABCD-1234');
    const route = getStateFromPath(url.slice(authLinking.prefixes[0].length), authLinking.config);
    expect(route?.routes).toMatchObject([
      { name: 'Auth', state: { routes: [{ name: 'MobileLogin', params: { inviteCode: 'ABCD-1234' } }] } },
    ]);
    expect(getStateFromPath('Owner', authLinking.config)).toBeUndefined();
  });

  it('opens the inbox on launch or tap and ignores a launch result after logout', async () => {
    const messaging = require('@react-native-firebase/messaging') as jest.Mock;
    const removeListener = jest.fn();
    const listen = jest.fn(() => removeListener);
    messaging.mockReturnValue({
      onNotificationOpenedApp: listen,
      getInitialNotification: async () => ({ data: { screen: 'Owner' } }),
    });
    const open = jest.fn();
    const unsubscribe = subscribeNotificationOpens(open);
    await Promise.resolve();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith();
    expect(listen).toHaveBeenCalledWith(open);
    unsubscribe();
    expect(removeListener).toHaveBeenCalledTimes(1);
    subscribeNotificationOpens(open)();
    await Promise.resolve();
    expect(open).toHaveBeenCalledTimes(1);
  });
});
