import { StyleSheet } from 'react-native';

export const RESIDENT_DRAWER_COLORS = {
  primary: '#635BFF',
  primaryDark: '#463ED1',
  surface: '#F5F7FA',
  pureWhite: '#FFFFFF',
  ink: '#111827',
  muted: '#6B7280',
  onPrimary: '#FFFFFF',
  tint: '#EBEAFF',
  error: '#DC2626',
  errorRed: '#DC2626',
  errorRedSoft: '#FEF2F2',
  line: '#E5E7EB',
} as const;

export const RESIDENT_DRAWER_SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const RESIDENT_DRAWER_RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const RESIDENT_DRAWER_TYPOGRAPHY = StyleSheet.create({
  brandTitle: {
    fontSize: 20,
    fontFamily: 'InterBold',
    lineHeight: 26,
    color: RESIDENT_DRAWER_COLORS.onPrimary,
    letterSpacing: -0.3,
  },
  brandSubtitle: {
    fontSize: 11,
    fontFamily: 'InterSemiBold',
    lineHeight: 15,
    color: RESIDENT_DRAWER_COLORS.tint,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  residentName: {
    fontSize: 16,
    fontFamily: 'InterBold',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.ink,
  },
  residentMeta: {
    fontSize: 13,
    fontFamily: 'Inter',
    lineHeight: 18,
    color: RESIDENT_DRAWER_COLORS.muted,
  },
  sectionLabel: {
    fontSize: 10,
    fontFamily: 'InterBold',
    lineHeight: 14,
    color: RESIDENT_DRAWER_COLORS.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  menuItem: {
    fontSize: 15,
    fontFamily: 'InterMedium',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.ink,
  },
  menuItemActive: {
    fontSize: 15,
    fontFamily: 'InterSemiBold',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.pureWhite,
  },
  menuItemMuted: {
    fontSize: 15,
    fontFamily: 'Inter',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.muted,
  },
  footerButton: {
    fontSize: 15,
    fontFamily: 'InterSemiBold',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.errorRed,
  },
  footerButtonActive: {
    fontSize: 15,
    fontFamily: 'InterSemiBold',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.pureWhite,
  },
});

export const RESIDENT_DRAWER_SHADOWS = StyleSheet.create({
  card: {
    shadowColor: RESIDENT_DRAWER_COLORS.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  cardHover: {
    shadowColor: RESIDENT_DRAWER_COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 5,
  },
  avatar: {
    shadowColor: RESIDENT_DRAWER_COLORS.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
});

export const RESIDENT_DRAWER_ICON_SIZE = 22;
export const RESIDENT_DRAWER_AVATAR_SIZE = 56;
export const RESIDENT_DRAWER_ITEM_HEIGHT = 48;
export const RESIDENT_DRAWER_SECTION_GAP = 16;
