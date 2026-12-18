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
  /** Share of the budget an even pace would have used by the end of today (0..1). */
  paceShare: number;
  /** ok: on track; fast: spending ahead of the calendar; over: budget exceeded. */
  state: "ok" | "fast" | "over";
};

export function budgetStatus(budget: number, spent: number, today: LocalDay, startDay: number): BudgetStatus {
  const cycle = cycleRange(today, startDay);
  const length = daysBetween(cycle.start, cycle.end);
  const daysLeft = daysBetween(today, cycle.end); // counts today
  const left = budget - spent;
  // By the end of today you'd have used this much if spending evenly.
  const paceShare = (length - daysLeft + 1) / length;
  const expected = budget * paceShare;
  return {
    budget,
    spent,
    left,
    daysLeft,
    perDay: left > 0 ? Math.floor(left / daysLeft) : 0,
    paceShare,
    state: spent > budget ? "over" : spent > expected ? "fast" : "ok",
  };
}

/**
 * Running total of spending across `range`, one point per day (or per month for a year),
 * stopping after `until` when given (so the current period's line ends today).
 */
export function cumulativeSpend(txs: Tx[], range: DayRange, bucket: "day" | "month", until?: LocalDay): number[] {
  const startYear = Number(range.start.slice(0, 4));
  const startMonth = Number(range.start.slice(5, 7));
  const indexOf = (day: LocalDay) =>
    bucket === "day"
      ? daysBetween(range.start, day)
      : (Number(day.slice(0, 4)) - startYear) * 12 + Number(day.slice(5, 7)) - startMonth;

  const length = indexOf(addDays(range.end, -1)) + 1;
  const perBucket = new Array<number>(length).fill(0);
  for (const t of txs) {
    if (t.type === "expense" && inRange(t.date, range)) perBucket[indexOf(t.date)] += t.amount;
  }
  let running = 0;
  const series = perBucket.map((v) => (running += v));
  if (until === undefined || until >= range.end) return series;
  if (until < range.start) return [];
  return series.slice(0, indexOf(until) + 1);
}
