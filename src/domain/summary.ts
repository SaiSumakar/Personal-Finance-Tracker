// Pure money summaries for Home, Activity and Insights. Transfers move money between your own
// accounts, so they never count as spending or income.

import { addDays, cycleSoFar, daysBetween, inRange, previousCycleRange, type DayRange, type LocalDay } from "./dates";
import type { Transaction } from "./entities/transaction";

type Tx = Pick<Transaction, "type" | "amount" | "categoryId" | "date">;

/** Total of one type, optionally only inside `range` and only for one category. */
export function sumOf(txs: Tx[], type: "expense" | "income", range?: DayRange, categoryId?: string): number {
  let total = 0;
  for (const t of txs) {
    if (t.type === type && (!range || inRange(t.date, range)) && (categoryId === undefined || t.categoryId === categoryId)) {
      total += t.amount;
    }
  }
  return total;
}

export function totals(txs: Tx[]): { income: number; expense: number } {
  return { income: sumOf(txs, "income"), expense: sumOf(txs, "expense") };
}

type CategoryAmount = { categoryId: string | null; amount: number };
/** The rolled-up slice (categoryId null) carries how many categories it holds. */
type Slice = CategoryAmount & { count?: number };

/** Spending per category, largest first. */
export function spendingByCategory(txs: Tx[]): CategoryAmount[] {
  const byId = new Map<string, number>();
  for (const t of txs) {
    if (t.type === "expense" && t.categoryId) byId.set(t.categoryId, (byId.get(t.categoryId) ?? 0) + t.amount);
  }
  return [...byId].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount);
}

/**
 * At most `max` slices; the rest grouped as one slice (categoryId null, with its `count` of categories) at the end.
 * A category over its budget in `budgets` always keeps its own slice, so it can't hide in the rest.
 */
export function topSlices(rows: CategoryAmount[], max = 6, budgets?: ReadonlyMap<string | null, number>): Slice[] {
  if (rows.length <= max) return rows;
  const tail = rows.slice(max - 1);
  const over = (r: CategoryAmount) => r.categoryId !== null && r.amount > (budgets?.get(r.categoryId) ?? Infinity);
  const rest = tail.filter((r) => !over(r));
  const amount = rest.reduce((total, r) => total + r.amount, 0);
  return [...rows.slice(0, max - 1), ...tail.filter(over), ...(rest.length ? [{ categoryId: null, amount, count: rest.length }] : [])];
}

/**
 * Adds what each slice came to in an earlier stretch. The rolled-up slice gets everything the named
 * slices don't cover, so the earlier amounts of all slices still add up to the earlier total.
 */
export function withBefore<S extends CategoryAmount>(slices: S[], earlier: CategoryAmount[]): (S & { before: number })[] {
  const named = new Set(slices.map((s) => s.categoryId));
  return slices.map((s) => ({
    ...s,
    before: earlier.reduce(
      (total, e) => (s.categoryId === null ? !named.has(e.categoryId) : e.categoryId === s.categoryId) ? total + e.amount : total,
      0,
    ),
  }));
}

/** A round chart maximum at or above `max`: 1, 2 or 5 times a power of ten, at least ₹1. */
export function axisTop(max: number): number {
  let unit = 100;
  while (unit * 10 <= max) unit *= 10;
  return [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= max)!;
}

/**
 * How a period's spending so far compares with the one before at the same point: the difference,
 * or null when the one before had no spending at all (nothing to compare with). An earlier period
 * that spent nothing *by this point* still compares: it just counts as ₹0 there.
 */
export function spendChange(total: number, before: number, earlierTotal: number): number | null {
  return earlierTotal > 0 || before > 0 ? total - before : null;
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
export function pace(
  txs: (Tx & { repeatingId?: string | null })[],
  today: LocalDay,
  startDay: number,
): { spent: number; spentToday: number; spentOnBills: number; spentTodayOnBills: number; previous: number } {
  const { elapsed, soFar } = cycleSoFar(today, startDay);
  const prev = previousCycleRange(today, startDay);
  const cut = addDays(prev.start, elapsed);
  return {
    spent: sumOf(txs, "expense", soFar),
    spentOnBills: sumOf(txs.filter((t) => t.repeatingId), "expense", soFar),
    spentToday: sumOf(txs, "expense", { start: today, end: soFar.end }),
    spentTodayOnBills: sumOf(txs.filter((t) => t.repeatingId), "expense", { start: today, end: soFar.end }),
    previous: sumOf(txs, "expense", { start: prev.start, end: cut < prev.end ? cut : prev.end }),
  };
}

export type BudgetStatus = {
  budget: number;
  spent: number;
  /** Negative when over budget. */
  left: number;
  daysLeft: number;
  /** What can still be spent today: an even share of what was left this morning, less what today took. Unpaid bills due this month (late ones too) are set aside first. Never below 0. */
  safeToday: number;
  /** Everyday spending today: a bill paid today was set aside, so it isn't counted here. */
  spentToday: number;
  /** Share of the budget an even pace would have used by the end of today (0..1). */
  paceShare: number;
  /** ok: on track; fast: spending ahead of the calendar; bills: less left than the bills still due; over: budget exceeded. */
  state: "ok" | "fast" | "bills" | "over";
  /** Repeating expenses due this month and not paid yet, late ones included. */
  billsDue: number;
  /** Still unpaid from earlier months: shown apart, since an earlier month's bills don't come out of this one's budget. */
  lateBefore: number;
};

export function budgetStatus(
  budget: number,
  { spent, spentToday: allToday, spentOnBills = 0, spentTodayOnBills = 0 }: { spent: number; spentToday: number; spentOnBills?: number; spentTodayOnBills?: number },
  today: LocalDay,
  startDay: number,
  bills: { due: LocalDay; amount: number }[],
): BudgetStatus {
  const { cycle, length, elapsed } = cycleSoFar(today, startDay);
  const billsDue = sumDue(bills.filter((b) => b.due >= cycle.start));
  const lateBefore = sumDue(bills.filter((b) => b.due < cycle.start));
  const daysLeft = length - elapsed + 1; // counts today
  const left = budget - spent;
  // By the end of today you'd have used this much if spending evenly.
  const paceShare = elapsed / length;
  // Bills are paid once, not day by day: the pace compares everyday spending with what the bills leave of the budget,
  // so paying a bill that was set aside doesn't change the verdict.
  const expected = (budget - spentOnBills - billsDue) * paceShare;
  // A bill paid today was set aside already: only everyday spending comes off today's share.
  const spentToday = allToday - spentTodayOnBills;
  return {
    budget,
    spent,
    left,
    daysLeft,
    safeToday: Math.max(0, Math.floor((left + spentToday - billsDue) / daysLeft) - spentToday),
    spentToday,
    billsDue,
    lateBefore,
    paceShare,
    state: spent > budget ? "over" : billsDue > left ? "bills" : spent - spentOnBills > expected ? "fast" : "ok",
  };
}

const sumDue = (bills: { amount: number }[]) => bills.reduce((sum, b) => sum + b.amount, 0);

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
