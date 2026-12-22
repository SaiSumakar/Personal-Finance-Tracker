// 4-pt grid: charts, figures and rows snap to it.
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** xl: cards, groups and sheets-in-page; the softer corner reads as one family with the pills. */
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

/** Minimum touch target: 48dp (Android) covers 44pt (iOS). */
export const touchTarget = 48;

/** The floating tab bar (ported from AfterWord). */
export const tabBar = {
  height: 60,
  padding: 6,
  radius: 30,
  /** Distance from the screen edges. */
  inset: spacing.lg,
  /** Smallest gap to the bottom edge when there is no safe-area inset. */
  minBottom: spacing.md,
} as const;

export const fabSize = 56;

/**
 * A surface card in a page: cards, insight cards, the balance header, their skeletons. Padding
 * matches the 20 corner so content sits evenly inside the curve; `cardGap` spaces what's inside.
 */
export const card = { marginHorizontal: spacing.lg, marginBottom: spacing.lg, padding: radius.lg, borderRadius: radius.xl } as const;
export const cardGap = spacing.lg;

/** Buttons and inputs: one height everywhere. */
export const controlHeight = 48;

/**
 * Motion: short, exponential ease-out in, quicker ease-in out. Curves are cubic-bezier points
 * (components/motion turns them into easings), so this file stays free of the animation library.
 */
export const motion = {
  /** Entering and changing: starts fast, settles gently. */
  easeOut: [0.23, 1, 0.32, 1],
  /** Leaving: picks up speed as it goes. */
  easeIn: [0.32, 0, 0.67, 0],
  /** Sheets rising: an iOS-like drawer curve. */
  drawer: [0.32, 0.72, 0, 1],
  sheetOpen: 300,
  sheetClose: 200,
  /** Charts growing to new values, rows and cards sliding into place. */
  change: 250,
  /** Something fading out of a list. */
  exit: 150,
  /** Skeleton pulse, one way. */
  pulse: 800,
  /** Press dip under the finger (tabs, the Add button). */
  press: { duration: 200, dampingRatio: 0.75 },
  /** Pill tabs: the leading edge runs ahead, the trailing edge catches up, so the pill stretches. */
  lead: { duration: 260, dampingRatio: 0.9 },
  trail: { duration: 420, dampingRatio: 0.82 },
} as const;
