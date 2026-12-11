import React, { ReactNode } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PALETTE } from '../../theme/colors';

const logo = require('../../../assets/grihasutra-logo.png');

export function PhoneAuthLayout({ title, subtitle, onBack, backDisabled, children }: {
  title: string; subtitle: string; onBack?: () => void; backDisabled?: boolean; children: ReactNode;
}) {
  const { height } = useWindowDimensions();
  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.page}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          <View style={[styles.column, { paddingTop: Math.min(120, Math.max(24, height * (onBack ? 0.065 : 0.17))) }]}>
            {onBack ? <AuthLink label="Back" disabled={backDisabled} onPress={onBack} /> : null}
            <View style={styles.heading}>
              <Image source={logo} resizeMode="contain" style={styles.logo} accessibilityLabel="GrihaSutra" testID="login-brand-logo" />
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>
            </View>
            <View style={styles.form}>{children}</View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AuthAction({ label, onPress, loading, disabled, testID }: {
  label: string; onPress: () => void; loading?: boolean; disabled?: boolean; testID: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ busy: loading, disabled: disabled || loading }}
      testID={testID} onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [styles.action, disabled && styles.disabled, pressed && { opacity: 0.82 }]}>
      {loading ? <ActivityIndicator color={PALETTE.neutral} /> : <Text style={styles.actionText}>{label}</Text>}
    </Pressable>
  );
}

export function AuthLink({ label, onPress, disabled, testID }: {
  label: string; onPress: () => void; disabled?: boolean; testID?: string;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      accessibilityState={{ disabled }} testID={testID} style={styles.link}>
      <Text style={[styles.linkText, disabled && styles.subtitle]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PALETTE.neutral },
  scroll: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 26, paddingBottom: 32 },
  column: { maxWidth: 440, width: '100%' },
  heading: { alignItems: 'center', marginBottom: 34, marginTop: 12 },
  logo: { width: 76, height: 76, borderRadius: 18, marginBottom: 28 },
  title: { color: PALETTE.primary, fontSize: 26, letterSpacing: -0.7, fontWeight: '700', textAlign: 'center' },
  subtitle: { color: PALETTE.muted, fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 5 },
  form: { gap: 12 },
  action: { minHeight: 54, borderRadius: 12, padding: 14, backgroundColor: PALETTE.primary, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  disabled: { opacity: 0.65 },
  actionText: { color: PALETTE.neutral, fontSize: 16, lineHeight: 23, fontWeight: '600', textAlign: 'center' },
  link: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  linkText: { color: PALETTE.primary, fontSize: 14, fontWeight: '600', textAlign: 'center', textDecorationLine: 'underline' },
});
