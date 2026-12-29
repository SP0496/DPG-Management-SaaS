import React from 'react';
import { subscribeNotificationOpens } from '../services/fcmNotifications';
import { DefaultTheme, NavigationContainer, useNavigationContainerRef, CommonActions, type NavigatorScreenParams } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SecuritySetupModal } from '../components/SecuritySetupModal';
import { useAuth } from '../context/AuthContext';
import { useSecurity } from '../context/SecurityContext';
import { AppLockScreen } from '../screens/auth/AppLockScreen';
import { OwnerVerified } from '../screens/auth/OwnerVerified';
import { SplashScreen } from '../screens/auth/SplashScreen';
import { COLORS } from '../theme/colors';
import { AuthNavigator, type AuthStackParamList } from './AuthNavigator';
import { authLinking } from './residentInvitationLink';
import { OwnerNavigator } from './OwnerNavigator';
import { ResidentDrawerNavigator } from './ResidentDrawerNavigator';

const AppNavigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: COLORS.iceBlue,
    card: COLORS.midnightNavy,
    text: COLORS.midnightNavy,
    border: COLORS.navyBorder,
    primary: COLORS.midnightNavy,
    notification: COLORS.tangerine,
  },
};

// Unified stack that contains all possible screens to avoid navigator switching
// which causes "unmounted component" errors with Drawer navigators in tests
export type RootRoutes = {
  Auth: NavigatorScreenParams<AuthStackParamList> | undefined;
  Owner: undefined;
  Resident: undefined;
  AppLock: undefined;
  SecuritySetupModal: undefined;
};
const RootStack = createNativeStackNavigator<RootRoutes>();

export const RootNavigator: React.FC = () => {
  const { isAuthenticated, user, isBootstrapping } = useAuth();
  const { isAppLocked } = useSecurity();
  const navigation = useNavigationContainerRef<RootRoutes>();
  const [revealed, setRevealed] = React.useState(false);
  const finishReveal = React.useCallback(() => setRevealed(true), []);
  React.useEffect(() => {
    if (!revealed || !user || !isAuthenticated || isAppLocked || isBootstrapping) return;
    return subscribeNotificationOpens(() => {
      if (!navigation.isReady()) return;
      navigation.dispatch(CommonActions.navigate(user.role === 'OWNER'
        ? { name: 'Owner', params: { screen: 'Notifications', initial: false } }
        : { name: 'ResidentStack', params: { screen: 'Notifications', initial: false } }));
    });
  }, [navigation, revealed, user?.id, user?.role, isAuthenticated, isBootstrapping, isAppLocked]);

  if (!revealed || isBootstrapping) return <SplashScreen onFinish={finishReveal} />;

  const portalKey = isAppLocked
    ? 'app-lock'
    : isAuthenticated
      ? `auth-${user?.role ?? 'unknown'}`
      : 'guest';

  return (
    <>
      <NavigationContainer key={portalKey} ref={navigation} linking={authLinking} theme={AppNavigationTheme}>
        {isAuthenticated && !isAppLocked && user?.role === 'RESIDENT' ? (
          <ResidentDrawerNavigator />
        ) : (
          <RootStack.Navigator
            screenOptions={{
              headerShown: false,
              animation: 'none',
              contentStyle: { backgroundColor: COLORS.iceBlue },
            }}
          >
            {!isAuthenticated && <RootStack.Screen name="Auth" component={AuthNavigator} />}
            {isAppLocked && <RootStack.Screen name="AppLock" component={AppLockScreen} />}
            {isAuthenticated && !isAppLocked && user?.role === 'OWNER' && (
              <>
                <RootStack.Screen name="Owner" component={OwnerNavigator} />
                <RootStack.Screen name="SecuritySetupModal" component={SecuritySetupModal} />
              </>
            )}
          </RootStack.Navigator>
        )}
      </NavigationContainer>
      {!isAppLocked && <OwnerVerified />}
    </>
  );
};
