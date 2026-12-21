import type { LocalDay } from "../dates";
import type { TransactionType } from "./transaction";

export const REPEAT_UNITS = ["day", "week", "month", "year"] as const;
export type RepeatUnit = (typeof REPEAT_UNITS)[number];

/** Every `every` units, counted from `start`: the 31st stays the 31st after a short month. */
export type Repeat = { unit: RepeatUnit; every: number; start: LocalDay };

/** Money that moves regularly. Accounts, category and amount mean what they do on a Transaction. */
export type RepeatingPayment = Repeat & {
  id: string;
  type: TransactionType;
  /** Becomes the note of each payment, which is how one logged by hand is recognised. */
  name: string;
  amount: number;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  /** The oldest date not paid or skipped yet. */
  nextDue: LocalDay;
  pausedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
