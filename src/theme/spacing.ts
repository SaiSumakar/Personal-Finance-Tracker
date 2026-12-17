// 4-pt grid: charts, figures and rows snap to it.
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/** Minimum touch target: 48dp (Android) covers 44pt (iOS). */
export const touchTarget = 48;

/** The floating tab bar (ported from AfterWord). */
export const tabBar = {
  height: 60,
  padding: 6,
  radius: 28,
  /** Distance from the screen edges. */
  inset: spacing.lg,
  /** Smallest gap to the bottom edge when there is no safe-area inset. */
  minBottom: spacing.md,
} as const;

export const fabSize = 56;
