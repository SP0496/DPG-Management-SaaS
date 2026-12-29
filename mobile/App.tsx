import 'react-native-gesture-handler';
import React from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { PortalDataProvider } from './src/context/PortalDataContext';
import { SecurityProvider } from './src/context/SecurityContext';
import { RootNavigator } from './src/navigation/RootNavigator';
import { COLORS } from './src/theme/colors';

const AppContent: React.FC = () => {
  const { isAuthenticated } = useAuth();
  return (
    <SecurityProvider isAuthenticated={isAuthenticated}>
      <PortalDataProvider>
        <StatusBar style="dark" backgroundColor={COLORS.canvas} />
        <RootNavigator />
      </PortalDataProvider>
    </SecurityProvider>
  );
};

export default function App() {
  useFonts({
    Inter: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'),
    InterMedium: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'),
    InterSemiBold: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'),
    InterBold: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
    SourceCodePro: require('@expo-google-fonts/source-code-pro/400Regular/SourceCodePro_400Regular.ttf'),
  });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
