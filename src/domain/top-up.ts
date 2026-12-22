// Accounts that can't really go below zero: noticing it, and guessing the top-up that was missed.
// Spending is never refused for it. The payment already happened, so it is Trace's balance that is off.

import type { Account } from "./entities/account";
import type { Transaction } from "./entities/transaction";
import { mainAccount, type HistoryItem } from "./quick-entry";

type WithBalance = Pick<Account, "type" | "openingBalance"> & { balance: number };

/** Cards, and accounts that started as money owed (a loan), are meant to be below zero. */
const isDebt = (account: Pick<Account, "type" | "openingBalance">) => account.type === "card" || account.openingBalance < 0;

export const isBelowZero = (account: WithBalance) => account.balance < 0 && !isDebt(account);

/** Its balance is asked for as what is owed: a card, or a loan not paid off yet. */
export const isOwing = (account: WithBalance) => account.type === "card" || (account.openingBalance < 0 && account.balance < 0);

/** The real balance from a typed amount: what is owed is kept negative, credit on a card (overpaid) positive. */
export const realBalance = (entered: number, owed: boolean, inCredit: boolean) => (owed && !inCredit ? -entered : entered);

/**
 * What you have and what you owe; `have - owe` is the total balance. Cash below zero is a missing
 * entry, not a debt, so it stays with what you have.
 */
export function splitOwed<T extends WithBalance>(accounts: T[]): { having: T[]; owing: T[]; have: number; owe: number } {
  const isOwed = (a: T) => a.balance < 0 && !isBelowZero(a);
  const having = accounts.filter((a) => !isOwed(a));
  const owing = accounts.filter(isOwed);
  const sum = (list: T[]) => list.reduce((total, a) => total + a.balance, 0);
  return { having, owing, have: sum(having), owe: Math.abs(sum(owing)) };
}

/**
 * How much is missing when paying `amount` takes the account below zero; 0 when it doesn't. An
 * account already below zero gives 0: one top-up can't explain it, and asking every time would nag.
 */
export function shortBy(account: WithBalance, amount: number): number {
  return isDebt(account) || account.balance < 0 ? 0 : Math.max(0, amount - account.balance);
}

/** Why an account below zero can't be right, for the places that show one. */
export function belowZeroHint(type: Account["type"]): string {
  const cause = "Money you added may be missing here, or some payments came from another account.";
  if (type === "cash") return `Cash can't go below zero. ${cause}`;
  if (type === "wallet") return `A wallet can't go below zero. ${cause}`;
  return `Unless this account has an overdraft, it can't go below zero. ${cause}`;
}

/** Offered until there are top-ups to learn from, in paise. */
const COMMON_AMOUNTS = [200_00, 1000_00, 2000_00];

/**
 * Three amounts to offer, smallest first. Amounts this account was topped up with before, most used
 * first (then latest), each take the place of the nearest common one. `transfers`: newest first.
 */
export function topUpAmounts(transfers: Pick<Transaction, "toAccountId" | "amount">[], accountId: string): number[] {
  const uses = new Map<number, number>();
  for (const t of transfers) if (t.toAccountId === accountId) uses.set(t.amount, (uses.get(t.amount) ?? 0) + 1);
  // The sort keeps ties in order, so the latest comes first.
  const own = [...uses].sort((a, b) => b[1] - a[1]).slice(0, COMMON_AMOUNTS.length).map(([amount]) => amount);

  const common = [...COMMON_AMOUNTS];
  // An own amount that is also a common one takes its place before others can.
  for (const amount of [...own].sort((a, b) => Number(common.includes(b)) - Number(common.includes(a)))) {
    const nearest = common.reduce((best, c, i) => (Math.abs(c - amount) < Math.abs(common[best] - amount) ? i : best), 0);
    common.splice(nearest, 1);
  }
  return [...own, ...common].sort((a, b) => a - b);
}

/**
 * Where a top-up most likely came from: the account that did it last, or else the bank account used
 * most. Never a card. Null when there is nothing to go by. Both lists: newest first.
 */
export function topUpSource(
  transfers: Pick<Transaction, "accountId" | "toAccountId">[],
  history: HistoryItem[],
  activeAccounts: Pick<Account, "id" | "type">[],
  accountId: string,
): string | null {
  const others = activeAccounts.filter((a) => a.id !== accountId && a.type !== "card");
  const last = transfers.find((t) => t.toAccountId === accountId && others.some((a) => a.id === t.accountId));
  return last?.accountId ?? mainAccount(history, others.filter((a) => a.type === "bank").map((a) => a.id));
}
