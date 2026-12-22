import type { DayRange, LocalDay } from "../dates";

export const TRANSACTION_TYPES = ["expense", "income", "transfer"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

/**
 * accountId: where money leaves (expense, transfer) or arrives (income).
 * toAccountId: transfer destination only. categoryId: required except on transfers.
 */
export type Transaction = {
  id: string;
  type: TransactionType;
  /** Minor units, always > 0; the type gives the direction. */
  amount: number;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  date: LocalDay;
  note: string | null;
  /** The repeating payment this pays. */
  repeatingId: string | null;
  /** Which of its dates. Null only on entries from before Trace stored this. */
  repeatingDue: LocalDay | null;
  createdAt: Date;
  updatedAt: Date;
};

export type TransactionFilter = {
  range?: DayRange;
  types?: TransactionType[];
  accountIds?: string[];
  categoryIds?: string[];
  /** Case-insensitive match on the note. */
  search?: string;
};

/** A note as matching sees it: trimmed, lower case, single spaces. "" when there is none. */
export const noteKey = (note: string | null | undefined) => note?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
