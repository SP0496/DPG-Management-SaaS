import React from 'react';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SecuritySetupModal } from '../components/SecuritySetupModal';
import { useAuth } from '../context/AuthContext';
import { useSecurity } from '../context/SecurityContext';
import { AppLockScreen } from '../screens/auth/AppLockScreen';
import { SplashScreen } from '../screens/auth/SplashScreen';
import { COLORS } from '../theme/colors';
import { AuthNavigator } from './AuthNavigator';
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
const RootStack = createNativeStackNavigator<{
  Auth: undefined;
  Owner: undefined;
  Resident: undefined;
  AppLock: undefined;
  Splash: undefined;
  SecuritySetupModal: undefined;
}>();

export const RootNavigator: React.FC = () => {
  const { isAuthenticated, user, isBootstrapping } = useAuth();
  const { isAppLocked } = useSecurity();

  return (
    <NavigationContainer linking={authLinking} theme={AppNavigationTheme}>
      <RootStack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: COLORS.iceBlue },
        }}
      >
        {isBootstrapping && <RootStack.Screen name="Splash" component={SplashScreen} />}
        {!isAuthenticated && <RootStack.Screen name="Auth" component={AuthNavigator} />}
        {isAppLocked && <RootStack.Screen name="AppLock" component={AppLockScreen} />}
        {isAuthenticated && !isAppLocked && user?.role === 'OWNER' && (
          <>
            <RootStack.Screen name="Owner" component={OwnerNavigator} />
            <RootStack.Screen name="SecuritySetupModal" component={SecuritySetupModal} />
          </>
        )}
        {isAuthenticated && !isAppLocked && user?.role === 'RESIDENT' && (
          <>
            <RootStack.Screen name="Resident" component={ResidentDrawerNavigator} />
            <RootStack.Screen name="SecuritySetupModal" component={SecuritySetupModal} />
          </>
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
};
