export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export type Settings = {
  theme: Theme;
  /** Day of the month the budget cycle starts (1-28). */
  cycleStartDay: number;
  defaultAccountId: string | null;
  hideBalances: boolean;
  /** When the user last exported a backup, for the reminder banner. */
  lastBackupAt: Date | null;
};

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  cycleStartDay: 1,
  defaultAccountId: null,
  hideBalances: false,
  lastBackupAt: null,
};
