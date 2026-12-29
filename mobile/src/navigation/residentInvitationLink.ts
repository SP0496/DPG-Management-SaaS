import type { LinkingOptions } from '@react-navigation/native';
import type { RootRoutes } from './RootNavigator';

const invitationScheme = 'com.pgmanagement.saas://';

export const authLinking: LinkingOptions<RootRoutes> = {
  prefixes: [invitationScheme],
  config: { screens: { Auth: { screens: { MobileLogin: 'invite/:inviteCode' } } } },
};

export function residentInvitationUrl(inviteCode: string): string {
  return invitationScheme + 'invite/' + encodeURIComponent(inviteCode);
}
