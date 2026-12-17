export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export type Settings = {
  theme: Theme;
  /** ISO 4217 code; one currency for the whole app. */
  currency: string;
  /** Day of the month the budget cycle starts (1-28). */
  cycleStartDay: number;
  defaultAccountId: string | null;
  hideBalances: boolean;
  appLock: boolean;
  /** When the user last exported a backup, for the reminder banner. */
  lastBackupAt: Date | null;
};

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  currency: "INR",
  cycleStartDay: 1,
  defaultAccountId: null,
  hideBalances: false,
  appLock: false,
  lastBackupAt: null,
};
