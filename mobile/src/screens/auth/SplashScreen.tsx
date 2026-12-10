import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../../theme/colors';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';

const GRIHASUTRA_LOGO = require('../../../assets/grihasutra-logo.png');

export const SplashScreen: React.FC = () => {
  return (
    <View style={styles.container}>
      <View style={styles.logoWrap}>
        <Image
          source={GRIHASUTRA_LOGO}
          style={styles.logoImage}
          resizeMode="cover"
          accessibilityLabel="GrihaSutra logo"
          testID="splash-brand-logo"
        />
      </View>
      <Text style={TYPOGRAPHY.h1}>GrihaSutra</Text>
      <Text style={styles.tagline}>Manage your PG, effortlessly</Text>
      <Text style={styles.subtitle}>Verifying encrypted session and account role...</Text>
      <ActivityIndicator size="large" color={COLORS.tangerine} style={styles.spinner} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F6F2F8',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  logoWrap: {
    width: 148,
    height: 148,
    borderRadius: RADII.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.navyBorder,
    marginBottom: SPACING.xs,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  tagline: {
    ...TYPOGRAPHY.bodyMedium,
    color: COLORS.midnightNavyMuted,
    textAlign: 'center',
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.midnightNavyMuted,
    textAlign: 'center',
    marginTop: SPACING.xs,
  },
  spinner: {
    marginTop: SPACING.sm,
  },
});
