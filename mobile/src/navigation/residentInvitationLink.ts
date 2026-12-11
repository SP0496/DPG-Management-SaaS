import type { LinkingOptions } from '@react-navigation/native';
import type { AuthStackParamList } from './AuthNavigator';

const invitationScheme = 'com.pgmanagement.saas://';

export const authLinking: LinkingOptions<AuthStackParamList> = {
  prefixes: [invitationScheme],
  config: { screens: { MobileLogin: 'invite/:inviteCode' } },
};

export function residentInvitationUrl(inviteCode: string): string {
  return invitationScheme + 'invite/' + encodeURIComponent(inviteCode);
}
