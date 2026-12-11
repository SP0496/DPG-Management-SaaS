import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { PortalDataProvider } from './src/context/PortalDataContext';
import { SecurityProvider } from './src/context/SecurityContext';
import { RootNavigator } from './src/navigation/RootNavigator';
import { COLORS } from './src/theme/colors';

const AppContent: React.FC = () => {
  const { isAuthenticated, user } = useAuth();
  const resident = user?.role === 'RESIDENT';
  return (
    <SecurityProvider isAuthenticated={isAuthenticated}>
      <PortalDataProvider key={user ? `${user.role}:${user.id}` : 'signed-out'}>
        <StatusBar style={resident ? 'light' : 'dark'}
          backgroundColor={resident ? COLORS.midnightNavy : COLORS.iceBlue} />
        <RootNavigator />
      </PortalDataProvider>
    </SecurityProvider>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
