import { StyleSheet } from 'react-native';

/**
 * Resident Drawer exclusive theme tokens.
 * Deep forest green, warm ivory, and white surfaces — isolated from global theme.
 * Does not affect Owner Portal or shared components.
 */

export const RESIDENT_DRAWER_COLORS = {
  // Primary brand colors
  forestGreen: '#1B4D3E',        // Deep forest green - primary brand
  forestGreenLight: '#2D6B5E',   // Lighter forest for hover/active
  forestGreenDark: '#0F3D2F',    // Darker forest for pressed states

  // Surface colors
  warmIvory: '#FDF8F3',          // Warm ivory - drawer background
  warmIvoryHover: '#F5EDE3',     // Slightly warmer for hover
  pureWhite: '#FFFFFF',          // Pure white - card surfaces
  whiteOverlay: 'rgba(255, 255, 255, 0.92)', // Semi-white for overlays

  // Text colors
  forestText: '#1B4D3E',         // Primary text on light surfaces
  forestTextMuted: '#4A7C6E',    // Muted text on light surfaces
  ivoryText: '#FDF8F3',          // Text on forest surfaces
  ivoryTextMuted: '#D4E4DA',     // Muted text on forest surfaces

  // Accent & feedback
  tangerine: '#FF8C00',          // Preserved from global theme for notifications
  tangerineSoft: '#FFF3E0',      // Soft tangerine background
  errorRed: '#C62828',           // Error states
  errorRedSoft: '#FEF2F2',       // Soft error background
  successGreen: '#2E7D32',       // Success states
  successGreenSoft: '#E8F5E9',   // Soft success background

  // Borders & dividers
  forestBorder: '#A8C9B8',       // Subtle forest border
  ivoryBorder: '#E8DFD4',        // Subtle ivory border

  // Backdrop
  backdrop: 'rgba(27, 77, 62, 0.5)', // Forest backdrop for modal dismissal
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
    fontWeight: '700',
    lineHeight: 26,
    color: RESIDENT_DRAWER_COLORS.ivoryText,
    letterSpacing: -0.3,
  },
  brandSubtitle: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
    color: RESIDENT_DRAWER_COLORS.ivoryTextMuted,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  residentName: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.forestText,
  },
  residentMeta: {
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
    color: RESIDENT_DRAWER_COLORS.forestTextMuted,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 14,
    color: RESIDENT_DRAWER_COLORS.forestTextMuted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  menuItem: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.forestText,
  },
  menuItemActive: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.pureWhite,
  },
  menuItemMuted: {
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.forestTextMuted,
  },
  footerButton: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.errorRed,
  },
  footerButtonActive: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    color: RESIDENT_DRAWER_COLORS.pureWhite,
  },
});

export const RESIDENT_DRAWER_SHADOWS = StyleSheet.create({
  card: {
    shadowColor: RESIDENT_DRAWER_COLORS.forestGreen,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  cardHover: {
    shadowColor: RESIDENT_DRAWER_COLORS.forestGreen,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 5,
  },
  avatar: {
    shadowColor: RESIDENT_DRAWER_COLORS.forestGreen,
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