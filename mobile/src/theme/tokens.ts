import { StyleSheet } from 'react-native';
import { COLORS } from './colors';

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const TYPOGRAPHY = StyleSheet.create({
  hero: {
    fontSize: 28,
    fontFamily: 'InterBold',
    lineHeight: 34,
    color: COLORS.midnightNavy,
    letterSpacing: -0.4,
  },
  h1: {
    fontSize: 22,
    fontFamily: 'InterBold',
    lineHeight: 28,
    color: COLORS.midnightNavy,
    letterSpacing: -0.2,
  },
  h2: {
    fontSize: 18,
    fontFamily: 'InterBold',
    lineHeight: 24,
    color: COLORS.midnightNavy,
  },
  h3: {
    fontSize: 16,
    fontFamily: 'InterSemiBold',
    lineHeight: 22,
    color: COLORS.midnightNavy,
  },
  body: {
    fontSize: 14,
    fontFamily: 'Inter',
    lineHeight: 20,
    color: COLORS.midnightNavy,
  },
  bodyMedium: {
    fontSize: 14,
    fontFamily: 'InterMedium',
    lineHeight: 20,
    color: COLORS.midnightNavy,
  },
  caption: {
    fontSize: 12,
    fontFamily: 'Inter',
    lineHeight: 16,
    color: COLORS.midnightNavyMuted,
  },
  label: {
    fontSize: 12,
    fontFamily: 'InterSemiBold',
    lineHeight: 16,
    color: COLORS.midnightNavy,
    letterSpacing: 0.3,
  },
});
