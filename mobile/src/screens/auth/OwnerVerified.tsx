import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../../context/AuthContext';

export function OwnerVerified() {
  const { isAuthenticated, pendingPhone, user } = useAuth();
  const [visible, setVisible] = React.useState(false);
  const requested = React.useRef(false);
  React.useEffect(() => {
    if (!isAuthenticated) requested.current = Boolean(pendingPhone);
  }, [isAuthenticated, pendingPhone]);

  React.useEffect(() => {
    if (!isAuthenticated) {
      setVisible(false);
      return;
    }
    if (!requested.current || user?.role !== 'OWNER') return;
    requested.current = false;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), 1800);
    return () => clearTimeout(timer);
  }, [isAuthenticated, user?.role]);

  if (!visible || !isAuthenticated || user?.role !== 'OWNER') return null;
  return (
    <SafeAreaView style={styles.page} accessibilityViewIsModal>
      <StatusBar style="light" backgroundColor="#10B981" />
      <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.halo}>
        <View style={styles.check}>
          <Ionicons name="checkmark" color="#10B981" size={44} />
        </View>
      </View>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
        Mobile number verified.
      </Text>
      <Text style={styles.body}>Welcome back. Taking you to your GrihaSutra Kendra dashboard.</Text>
      <View style={styles.footer}>
        <View style={styles.dot} />
        <Text style={styles.label}>Ready - Redirecting to Dashboard</Text>
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { ...StyleSheet.absoluteFillObject, backgroundColor: '#10B981' },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  halo: { backgroundColor: 'rgba(255,255,255,0.25)', width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center' },
  check: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  title: { textAlign: 'center', fontFamily: 'InterBold', fontSize: 24, lineHeight: 30, letterSpacing: -0.25, color: '#002113', marginTop: 24 },
  body: { fontFamily: 'Inter', textAlign: 'center', maxWidth: 320, fontSize: 16, lineHeight: 24, color: '#002113', marginTop: 4 },
  footer: { marginTop: 48, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF' },
  label: { flexShrink: 1, textAlign: 'center', fontFamily: 'InterMedium', fontSize: 14, color: '#002113' },
});
