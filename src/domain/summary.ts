// Pure money summaries for Home and Activity. Transfers move money between your own
// accounts, so they never count as spending or income.

import { addDays, cycleRange, daysBetween, inRange, previousCycleRange, type DayRange, type LocalDay } from "./dates";
import type { Transaction } from "./entities/transaction";

type Tx = Pick<Transaction, "type" | "amount" | "categoryId" | "date">;

const sum = (txs: Tx[], type: "expense" | "income") =>
  txs.reduce((total, t) => (t.type === type ? total + t.amount : total), 0);

export function totals(txs: Tx[]): { income: number; expense: number } {
  return { income: sum(txs, "income"), expense: sum(txs, "expense") };
}

export type CategoryAmount = { categoryId: string | null; amount: number };

/** Spending per category, largest first. */
export function spendingByCategory(txs: Tx[]): CategoryAmount[] {
  const byId = new Map<string, number>();
  for (const t of txs) {
    if (t.type === "expense" && t.categoryId) byId.set(t.categoryId, (byId.get(t.categoryId) ?? 0) + t.amount);
  }
  return [...byId].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount);
}

/** At most `max` slices; the rest grouped as one "Other" slice (categoryId null) at the end. */
export function topSlices(rows: CategoryAmount[], max = 6): CategoryAmount[] {
  if (rows.length <= max) return rows;
  const rest = rows.slice(max - 1).reduce((total, r) => total + r.amount, 0);
  return [...rows.slice(0, max - 1), { categoryId: null, amount: rest }];
}

/** Expense total per day. */
export function expenseByDay(txs: Tx[]): Map<LocalDay, number> {
  const days = new Map<LocalDay, number>();
  for (const t of txs) if (t.type === "expense") days.set(t.date, (days.get(t.date) ?? 0) + t.amount);
  return days;
}

/** The days to load so `pace` can compare this cycle with the last one. */
export function paceWindow(today: LocalDay, startDay: number): DayRange {
  return { start: previousCycleRange(today, startDay).start, end: addDays(today, 1) };
}

/**
 * Spending this cycle so far, against the previous cycle up to the same day of the cycle
 * ("₹2,310 less than this point last month").
 */
export function pace(txs: Tx[], today: LocalDay, startDay: number): { spent: number; previous: number } {
  const current = cycleRange(today, startDay);
  const prev = previousCycleRange(today, startDay);
  const elapsed = daysBetween(current.start, today) + 1;
  const cut = addDays(prev.start, elapsed);
  const prevSoFar = { start: prev.start, end: cut < prev.end ? cut : prev.end };
  const soFar = { start: current.start, end: addDays(today, 1) };
  return {
    spent: sum(txs.filter((t) => inRange(t.date, soFar)), "expense"),
    previous: sum(txs.filter((t) => inRange(t.date, prevSoFar)), "expense"),
  };
}

export type BudgetStatus = {
  budget: number;
  spent: number;
  /** Negative when over budget. */
  left: number;
  daysLeft: number;
  /** What can be spent per remaining day to land on budget; 0 when nothing is left. */
  perDay: number;
  /** ok: on track; fast: spending ahead of the calendar; over: budget exceeded. */
  state: "ok" | "fast" | "over";
};

export function budgetStatus(budget: number, spent: number, today: LocalDay, startDay: number): BudgetStatus {
  const cycle = cycleRange(today, startDay);
  const length = daysBetween(cycle.start, cycle.end);
  const daysLeft = daysBetween(today, cycle.end); // counts today
  const left = budget - spent;
  // By the end of today you'd have used this much if spending evenly.
  const expected = (budget * (length - daysLeft + 1)) / length;
  return {
    budget,
    spent,
    left,
    daysLeft,
    perDay: left > 0 ? Math.floor(left / daysLeft) : 0,
    state: spent > budget ? "over" : spent > expected ? "fast" : "ok",
  };
}
