export const ACCOUNT_TYPES = ["cash", "bank", "card", "wallet"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export type Account = {
  id: string;
  name: string;
  type: AccountType;
  /** Minor units; may be negative (card debt). */
  openingBalance: number;
  /** Index into the theme's category palette, so dark mode can lift it. */
  colorIndex: number;
  icon: string | null;
  sortOrder: number;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Balance is never stored: opening balance plus money in minus money out, computed by a query. */
export type AccountBalance = { accountId: string; balance: number };
