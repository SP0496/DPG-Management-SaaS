import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PALETTE } from '../theme/colors';
import { RADII, SPACING } from '../theme/tokens';

export type BadgeTone =
  | 'accent'
  | 'navy'
  | 'soft'
  | 'tint'
  | 'success'
  | 'warning'
  | 'error'
  | 'brand'
  | 'neutral';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

const TONE_STYLES: Record<BadgeTone, { bg: string; border: string; text: string }> = {
  accent: { bg: PALETTE.brand, border: PALETTE.brand, text: PALETTE.neutral },
  brand: { bg: PALETTE.brandTint, border: PALETTE.brandBorder, text: PALETTE.brandDark },
  tint: { bg: PALETTE.brandTint, border: PALETTE.brandBorder, text: PALETTE.brandDark },
  navy: { bg: PALETTE.primary, border: PALETTE.primary, text: PALETTE.neutral },
  success: { bg: PALETTE.successTint, border: PALETTE.successBorder, text: PALETTE.successText },
  warning: { bg: PALETTE.warningTint, border: PALETTE.warningBorder, text: PALETTE.warningText },
  error: { bg: PALETTE.errorTint, border: PALETTE.errorBorder, text: PALETTE.errorText },
  soft: { bg: PALETTE.softBg, border: PALETTE.secondary, text: PALETTE.softText },
  neutral: { bg: PALETTE.softBg, border: PALETTE.secondary, text: PALETTE.softText },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, tone = 'soft' }) => {
  const palette = TONE_STYLES[tone];

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.text, { color: palette.text }]}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
    flexShrink: 0,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
