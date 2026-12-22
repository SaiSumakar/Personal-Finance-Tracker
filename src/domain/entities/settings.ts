import type { LocalDay } from "../dates";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** An entry on the catch-up list that isn't saved as a transaction yet. */
export type CatchUpItem = {
  date: LocalDay;
  amount: number;
  categoryId: string;
  accountId: string;
  note: string | null;
  /** The repeating payment it pays, for `date`. */
  repeatingId?: string;
};

export type Settings = {
  theme: Theme;
  /** Day of the month the budget cycle starts (1-28). */
  cycleStartDay: number;
  hideBalances: boolean;
  /** One-tap cards for common purchases on Home. */
  showQuickCards: boolean;
  /** The "Set a budget" tip was closed: Safe to spend stays away until there is a budget. */
  budgetTipDismissed: boolean;
  /** Catching up: days up to here are dealt with. */
  caughtUpTo: LocalDay | null;
  /** Catching up: "not now" hides the card until this day. */
  catchUpSnoozedTo: LocalDay | null;
  /** The unsaved catch-up list, so closing the app doesn't lose it. `quiet`: days marked as no spending. */
  catchUpDraft: { items: CatchUpItem[]; quiet: LocalDay[] };
  /** Names (as `noteKey`) that look monthly but the person doesn't want to track. */
  ignoredRepeats: string[];
  /** When the user last exported a backup, for the reminder banner. */
  lastBackupAt: Date | null;
  /** Android: the folder (a content URI) "Save to phone" writes backups to, once the person picked it. */
  backupFolder: string | null;
  /** The newest APK version the launch dialog already told the person about, so it asks once. */
  updatePromptedVersion: string | null;
};

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  cycleStartDay: 1,
  hideBalances: false,
  showQuickCards: true,
  budgetTipDismissed: false,
  caughtUpTo: null,
  catchUpSnoozedTo: null,
  catchUpDraft: { items: [], quiet: [] },
  ignoredRepeats: [],
  lastBackupAt: null,
  backupFolder: null,
  updatePromptedVersion: null,
};
