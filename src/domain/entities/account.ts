import type { LocalDay } from "../dates";

export const ACCOUNT_TYPES = ["cash", "bank", "card", "wallet"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export type Account = {
  id: string;
  name: string;
  type: AccountType;
  /** Minor units; may be negative (card debt). */
  openingBalance: number;
  /**
   * The day openingBalance was the real balance: the person typed it as "current balance" then.
   * Transactions dated before it are already part of it and don't move the balance. Null: all count.
   */
  balanceAsOf: LocalDay | null;
  /** Index into the theme's category palette, so dark mode can lift it. */
  colorIndex: number;
  sortOrder: number;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Balance is never stored: opening balance plus money in minus money out, computed by a query. */
export type AccountBalance = { accountId: string; balance: number };
