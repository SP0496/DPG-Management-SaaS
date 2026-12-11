export const PALETTE = {
  neutral: '#FDFDFF',
  primary: '#111111',
  secondary: '#E5E6EB',
  muted: '#55565E',
  backdrop: 'rgba(17, 17, 17, 0.42)',
} as const;

// Compatibility aliases for the shared mobile components.
export const COLORS = {
  iceBlue: PALETTE.neutral,
  iceBlueLight: PALETTE.neutral,
  iceBlueShade: PALETTE.secondary,
  midnightNavy: PALETTE.primary,
  midnightNavyHover: '#2B2C31',
  midnightNavyMuted: PALETTE.muted,
  navyBorder: PALETTE.secondary,
  tangerine: PALETTE.secondary,
  tangerineHover: PALETTE.primary,
  tangerineTint: PALETTE.secondary,
  disabledBg: PALETTE.secondary,
  disabledText: PALETTE.muted,
} as const;
