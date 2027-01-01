import React, { ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import { PALETTE } from '../../theme/colors';

const ownerLogo = require('../../../assets/kendra-brand.png');
const tenantLogo = require('../../../assets/tenant-brand.png');

export function PhoneAuthLayout({ title, subtitle, onBack, backDisabled, children, tenant, tenantMasthead = false }: {
  title: string; subtitle: string; tenant?: boolean; tenantMasthead?: boolean; onBack?: () => void; backDisabled?: boolean; children: ReactNode;
}) {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = height < 720 || width < 360;
  const gutter = compact ? 16 : 24;
  const light = Boolean(tenant && !tenantMasthead);
  return (
    <SafeAreaView edges={tenantMasthead ? ['top', 'left', 'right'] : undefined} style={[styles.page, !light && styles.brand]}>
      <StatusBar style={light ? 'dark' : 'light'} backgroundColor={light ? PALETTE.canvas : PALETTE.brand} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={styles.scroll} testID="auth-scroll">
          <View style={{ paddingHorizontal: gutter, paddingTop: 4, paddingBottom: compact ? 16 : 28 }}>
            {onBack && (
              <Pressable accessibilityRole="button" accessibilityLabel="Back" testID="auth-back"
                onPress={onBack} disabled={backDisabled} style={styles.back}>
                <ArrowLeft size={24} color={light ? PALETTE.primary : PALETTE.neutral} />
              </Pressable>
            )}
            <View style={[styles.column, { paddingTop: compact ? 8 : 22 }]}>
              <View style={[styles.logo, !light && styles.logoBadge]} testID="auth-logo-frame">
                <Image source={tenant ? tenantLogo : ownerLogo} resizeMode="contain" style={styles.image}
                  accessibilityLabel="GrihaSutra" testID="login-brand-logo" />
              </View>
              <Text style={[styles.subtitle, styles.tagline, !light && styles.onBrand]}>
                A smarter way to manage your {tenant ? 'stay' : 'PG'}
              </Text>
            </View>
          </View>
          <View style={[styles.sheet, !light && styles.ownerSheet, { paddingHorizontal: gutter, paddingTop: compact ? 20 : 32 }, tenantMasthead && { paddingBottom: Math.max(insets.bottom, 24) }]}>
            <View style={styles.column}>
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={styles.title}>{title}</Text>
                <Text style={styles.subtitle}>{subtitle}</Text>
              </View>
              <View style={{ gap: compact ? 12 : 18 }}>{children}</View>
            </View>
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
  page: { flex: 1, backgroundColor: PALETTE.canvas },
  flex: { flex: 1 },
  brand: { backgroundColor: PALETTE.brand },
  onBrand: { color: PALETTE.neutral },
  scroll: { flexGrow: 1 },
  back: { alignSelf: 'flex-start', width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sheet: { flexGrow: 1, paddingBottom: 24 },
  ownerSheet: { backgroundColor: PALETTE.neutral, borderTopLeftRadius: 40, borderTopRightRadius: 40 },
  column: { maxWidth: 440, width: '100%', alignSelf: 'center' },
  heading: { marginBottom: 20 },
  logo: { width: '100%', maxWidth: 220, aspectRatio: 4, alignSelf: 'center' },
  logoBadge: { backgroundColor: '#FFFFFF', borderRadius: 16, paddingHorizontal: 16, paddingVertical: 8 },
  image: { width: '100%', height: '100%' },
  tagline: { textAlign: 'center', marginTop: 8 },
  title: { color: PALETTE.primary, fontSize: 26, letterSpacing: -0.7, fontFamily: 'InterBold' },
  subtitle: { color: PALETTE.muted, fontSize: 15, lineHeight: 22, fontFamily: 'Inter', marginTop: 5 },
  action: { minHeight: 56, borderRadius: 12, padding: 14, backgroundColor: PALETTE.brand, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  disabled: { opacity: 0.65 },
  actionText: { color: PALETTE.neutral, fontSize: 16, lineHeight: 23, fontFamily: 'InterSemiBold', textAlign: 'center' },
  link: { minHeight: 44, maxWidth: '100%', alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  linkText: { color: '#463ED1', fontSize: 14, fontFamily: 'InterSemiBold', textAlign: 'center', textDecorationLine: 'underline' },
});
