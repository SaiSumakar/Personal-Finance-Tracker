// The few things worth telling someone about their money right now, ranked by how much money
// they involve. Each rule stays silent when it lacks the history to be trustworthy.

import { format } from "date-fns";

import { unloggedDays, UNRECORDED_ID } from "./catch-up";
import { addDays, cycleSoFar, daysBetween, fromLocalDay, inRange, previousCycles, type DayRange, type LocalDay } from "./dates";
import type { Repeat } from "./entities/repeating";
import { noteKey as normalNote, type Transaction } from "./entities/transaction";
import { formatMoney } from "./money";
import { monthlyCost, nextAfter, type Bill } from "./repeating";
import { sumOf } from "./summary";

type Tx = Pick<Transaction, "type" | "amount" | "categoryId" | "date" | "note"> & { accountId?: string; repeatingId?: string | null; createdAt?: Date };

type InsightKind = "budget-risk" | "unusual" | "recurring" | "biggest" | "no-spend" | "savings" | "so-far";

export type Insight = {
  kind: InsightKind;
  title: string;
  body: string;
  tone: "good" | "warn" | "info";
  /** Ranking weight, roughly the money involved. */
  score: number;
  categoryId?: string;
};

type InsightInput = {
  /** Expenses and income from `insightWindow`, all accounts. */
  transactions: Tx[];
  today: LocalDay;
  startDay: number;
  /** Overall monthly budget, if set. */
  budget: number | null;
  /** Repeating expenses still to pay by the end of this month, late ones included. */
  bills: Bill[];
  /** Days up to here were caught up on, or marked as no spending. */
  caughtUpTo: LocalDay | null;
  /** Names (as `noteKey`) already tracked as repeating payments or refused: not worth suggesting. */
  skip: ReadonlySet<string>;
  categoryName: (id: string) => string;
};

/** Enough history for every rule: the current cycle plus the three before it. */
export function insightWindow(today: LocalDay, startDay: number): DayRange {
  return { start: previousCycles(today, startDay, 3)[2].start, end: addDays(today, 1) };
}

/** Comparisons with "your usual" need this many earlier months recorded from their start. */
const COMPARE_MONTHS = 2;
const UNUSUAL_RATIO = 1.5;
const UNUSUAL_MIN = 500_00;
const RECURRING_MIN_COUNT = 3;
const RECURRING_GAP = { min: 25, max: 35 };
const RECURRING_AMOUNT_TOLERANCE = 0.1;
const SAVINGS_MIN_CHANGE = 0.05;

const spend = (txs: Tx[], range: DayRange, categoryId?: string) => sumOf(txs, "expense", range, categoryId);
const shortDate = (day: LocalDay) => format(fromLocalDay(day), "d MMM");
/** A share as a whole percent that never contradicts the amount: not 0% for something, not 100% unless exact. */
export function percent(ratio: number): string {
  const whole = Math.round(ratio * 100);
  if (ratio > 0 && whole < 1) return "less than 1%";
  return `${ratio < 1 ? Math.min(whole, 99) : whole}%`;
}

const noteKey = (t: Tx) => (t.type === "expense" && t.categoryId !== UNRECORDED_ID ? normalNote(t.note) || undefined : undefined);

type Recurring = {
  /** The normalised note that ties the payments together. */
  key: string;
  name: string;
  amount: number;
  categoryId: string | null;
  accountId?: string;
  /** The chain's first and latest payment days. */
  first: LocalDay;
  last: LocalDay;
  /** Average days between the payments in the chain. */
  gap: number;
  /** A 28-day recharge, not a monthly bill: no gap in the chain is as long as a month. */
  every28: boolean;
};

/**
 * Regular payments: expenses with the same note, a similar amount (within 10% of the latest)
 * and about a month apart, at least three times in a row up to the latest one.
 */
function findRecurring(txs: Tx[]): Recurring[] {
  const byNote = new Map<string, Tx[]>();
  for (const t of txs) {
    const key = noteKey(t);
    if (key) byNote.set(key, [...(byNote.get(key) ?? []), t]);
  }
  const found: Recurring[] = [];
  for (const [key, items] of byNote) {
    const sorted = [...items].sort((a, b) => (a.date < b.date ? -1 : 1));
    const latest = sorted[sorted.length - 1];
    let first = sorted.length - 1;
    for (let i = sorted.length - 1; i > 0; i--) {
      const gap = daysBetween(sorted[i - 1].date, sorted[i].date);
      const similar = Math.abs(sorted[i - 1].amount - latest.amount) <= latest.amount * RECURRING_AMOUNT_TOLERANCE;
      if (gap < RECURRING_GAP.min || gap > RECURRING_GAP.max || !similar) break;
      first = i - 1;
    }
    const chain = sorted.length - first;
    if (chain >= RECURRING_MIN_COUNT) {
      found.push({
        key,
        name: latest.note!.trim(),
        amount: latest.amount,
        categoryId: latest.categoryId,
        accountId: latest.accountId,
        first: sorted[first].date,
        last: latest.date,
        every28: sorted.slice(first + 1).every((t, i) => Math.abs(daysBetween(sorted[first + i].date, t.date) - 28) <= 1),
        gap: Math.round(daysBetween(sorted[first].date, latest.date) / (chain - 1)),
      });
    }
  }
  return found;
}

type Upcoming = { name: string; amount: number; categoryId: string | null; due: LocalDay };

/** How far back a missed payment still shows (it may just not be logged yet). */
const OVERDUE_GRACE_DAYS = 5;

export type RepeatSuggestion = { key: string; name: string; amount: number; categoryId: string | null; accountId?: string; last: LocalDay } & Pick<Repeat, "unit" | "every">;

/** Still coming: the next one isn't long overdue. */
const isCurrent = (r: Recurring, today: LocalDay) => daysBetween(today, addDays(r.last, r.gap)) >= -OVERDUE_GRACE_DAYS;

/**
 * Payments that look monthly and aren't tracked yet, biggest first. `skip` holds the names
 * (as `noteKey`) already tracked or refused. One that stopped coming isn't suggested.
 */
export function repeatSuggestions(txs: Tx[], today: LocalDay, skip: ReadonlySet<string>): RepeatSuggestion[] {
  return findRecurring(txs)
    .filter((r) => !skip.has(r.key) && isCurrent(r, today))
    .map(({ key, name, amount, categoryId, accountId, last, every28 }) => ({
      ...{ key, name, amount, categoryId, accountId, last },
      ...(every28 ? { unit: "day" as const, every: 28 } : { unit: "month" as const, every: 1 }),
    }))
    .sort((a, b) => b.amount - a.amount);
}

/** Regular payments that fell due inside `range` and have nothing recorded for them yet, by date. */
export function duePayments(txs: Tx[], range: DayRange): (Upcoming & { accountId?: string })[] {
  return findRecurring(txs)
    .flatMap((r) => {
      const due: LocalDay[] = [];
      // Monthly steps follow the calendar from the chain's first day, so month ends don't drift.
      const next = (day: LocalDay) => (r.every28 ? addDays(day, r.gap) : nextAfter({ unit: "month", every: 1, start: r.first }, day));
      for (let day = next(r.last); day < range.end; day = next(day)) if (day >= range.start) due.push(day);
      return due.map((day) => ({ name: r.name, amount: r.amount, categoryId: r.categoryId, accountId: r.accountId, due: day }));
    })
    .sort((a, b) => (a.due < b.due ? -1 : 1));
}

/** Every insight that applies, best first. Callers show the top few. */
export function buildInsights(input: InsightInput): Insight[] {
  const { transactions: txs, today, startDay, budget, caughtUpTo, skip, categoryName } = input;
  if (txs.length === 0) return [];
  const firstDay = txs.reduce((min, t) => (t.date < min ? t.date : min), txs[0].date);

  const money = (minor: number) => formatMoney(minor);
  const { cycle: current, length, elapsed, soFar } = cycleSoFar(today, startDay);
  // Days of this month the app has been in use: someone who started mid-month didn't spend nothing before.
  const used = daysBetween(firstDay > current.start ? firstDay : current.start, today) + 1;
  const previous = previousCycles(today, startDay, 3);
  const spentSoFar = spend(txs, soFar);
  // Bills late from earlier months don't come out of this month's budget.
  const bills = input.bills.filter((b) => b.due >= current.start);
  const insights: Insight[] = [];

  const found = findRecurring(txs);
  const recurringKeys = new Set(found.map((r) => r.key));

  // Budget at risk: everyday spending at today's rate would pass the budget before the month ends.
  // Regular payments happen once, so they aren't part of the rate; those still due are added.
  if (budget !== null && used >= 3 && spentSoFar > 0 && spentSoFar <= budget) {
    // Unrecorded money and one-offs bigger than a week of even spending (a phone, a trip) aren't a daily habit either.
    const oneOff = (budget / length) * 7;
    const everyday = txs.filter((t) => !t.repeatingId && !recurringKeys.has(noteKey(t) ?? "") && t.categoryId !== UNRECORDED_ID && t.amount <= oneOff);
    const perDay = spend(everyday, soFar) / used;
    const toPay = bills.reduce((sum, b) => sum + b.amount, 0);
    const projected = spentSoFar + toPay + perDay * (length - elapsed);
    if (projected > budget * 1.05) {
      let day = today;
      const spentBy = (d: LocalDay) => spentSoFar + perDay * daysBetween(today, d) + bills.reduce((sum, b) => (b.due <= d ? sum + b.amount : sum), 0);
      while (spentBy(day) < budget) day = addDays(day, 1);
      insights.push({
        kind: "budget-risk",
        title: "Budget at risk",
        body: `At this pace${toPay > 0 ? `, with ${money(toPay)} of bills still due,` : ""} you'll pass your ${money(budget)} budget around ${shortDate(day)}.`,
        tone: "warn",
        // Weighted up: a warning you can still act on beats good news.
        score: (projected - budget) * 3,
      });
    }
  }

  // A category well above its usual for this point in the month.
  const known = previous.filter((p) => p.start >= firstDay);
  if (known.length >= COMPARE_MONTHS) {
    const categoryIds = new Set(txs.filter((t) => t.type === "expense" && t.categoryId && t.categoryId !== UNRECORDED_ID && inRange(t.date, soFar)).map((t) => t.categoryId!));
    // A month shorter than this one is cut at its own end.
    const sameDay = (p: DayRange) => (addDays(p.start, elapsed) < p.end ? addDays(p.start, elapsed) : p.end);
    for (const id of categoryIds) {
      const now = spend(txs, soFar, id);
      if (now < UNUSUAL_MIN) continue;
      const usual = known.reduce((sum, p) => sum + spend(txs, { start: p.start, end: sameDay(p) }, id), 0) / known.length;
      if (usual > 0 && now > usual * UNUSUAL_RATIO) {
        insights.push({
          kind: "unusual",
          title: `${categoryName(id)} is up`,
          body: `${(now / usual).toFixed(1)}× your usual for this point in the month: ${money(now)} against about ${money(Math.round(usual / 100) * 100)}.`,
          tone: "warn",
          score: now - usual,
          categoryId: id,
        });
      }
    }
  }

  // Recurring payments: same note, similar amount, about a month apart, three or more times.
  const recurring = found.filter((r) => !skip.has(r.key) && isCurrent(r, today));
  if (recurring.length > 0) {
    recurring.sort((a, b) => b.amount - a.amount);
    // A 28-day payment costs more than its amount in an average month.
    const total = monthlyCost(recurring.map((r) => ({ type: "expense", amount: r.amount, pausedAt: null, ...(r.every28 ? { unit: "day", every: 28 } : { unit: "month", every: 1 }) })));
    const list = recurring.slice(0, 3).map((r) => `${r.name} ${money(r.amount)}`).join(", ");
    insights.push({
      kind: "recurring",
      title: recurring.length === 1 ? "A regular payment" : `${recurring.length} regular payments`,
      body:
        recurring.length === 1
          ? `Looks like ${recurring[0].name} is a regular payment: ${money(recurring[0].amount)} ${recurring[0].every28 ? "every 28 days" : "a month"}.`
          : `${list}${recurring.length > 3 ? " and more" : ""}. About ${money(total)} a month in total.`,
      tone: "info",
      score: total * 3,
    });
  }

  // Biggest one-off expense this month (rent and other regular payments are already known).
  const thisMonth = txs.filter((t) => t.type === "expense" && inRange(t.date, soFar));
  const oneOffs = thisMonth.filter((t) => t.categoryId !== UNRECORDED_ID && !recurringKeys.has(noteKey(t) ?? ""));
  if (thisMonth.length >= 5 && oneOffs.length > 0) {
    const biggest = oneOffs.reduce((max, t) => (t.amount > max.amount ? t : max));
    const what = biggest.categoryId ? categoryName(biggest.categoryId) : "Uncategorised";
    const note = biggest.note?.trim();
    const detail = note && note.toLowerCase() !== what.toLowerCase() ? ` (${note})` : "";
    insights.push({
      kind: "biggest",
      title: "Biggest one-off expense",
      body: `${money(biggest.amount)} on ${what}${detail}, ${shortDate(biggest.date)}.`,
      tone: "info",
      score: biggest.amount / 2,
      categoryId: biggest.categoryId ?? undefined,
    });
  }

  // No-spend days so far this month (today isn't over, so it doesn't count). Days that may just not be logged don't either.
  if (elapsed >= 5) {
    const spentDays = new Set(thisMonth.map((t) => t.date));
    const unlogged = unloggedDays(txs, today, caughtUpTo);
    let quiet = 0;
    for (let day = firstDay > current.start ? firstDay : current.start; day < today; day = addDays(day, 1)) if (!spentDays.has(day) && !unlogged.has(day)) quiet++;
    if (quiet >= 2) {
      insights.push({
        kind: "no-spend",
        title: `${quiet} no-spend days`,
        body: `Days this month when you didn't spend anything.`,
        tone: "good",
        score: quiet * (spentSoFar / elapsed),
      });
    }
  }

  // Share of income kept last month, against the month before.
  // Ranges are half-open: data from the cycle's first day on covers it.
  if (firstDay <= previous[0].start) {
    const rate = (range: DayRange) => {
      const earned = sumOf(txs, "income", range);
      const spent = spend(txs, range);
      return earned > 0 ? { rate: (earned - spent) / earned, earned, spent } : null;
    };
    const outcome = (r: { rate: number; earned: number; spent: number }) =>
      r.rate >= 0 ? `kept ${percent(r.rate)} of your income` : `spent ${money(r.spent - r.earned)} more than you earned`;
    const last = rate(previous[0]);
    const before = firstDay <= previous[1].start ? rate(previous[1]) : null;
    if (last && before && Math.abs(last.rate - before.rate) >= SAVINGS_MIN_CHANGE) {
      const better = last.rate > before.rate;
      insights.push({
        kind: "savings",
        title: better ? "You saved more" : "You saved less",
        body:
          last.rate >= 0 && before.rate >= 0
            ? `You kept ${percent(last.rate)} of your income last month, ${better ? "up" : "down"} from ${percent(before.rate)}.`
            : `You ${outcome(last)} last month; the month before you ${outcome(before)}.`,
        tone: better ? "good" : "warn",
        score: Math.abs(last.rate - before.rate) * last.earned,
      });
    } else if (last && !before) {
      insights.push({
        kind: "savings",
        title: "Savings rate",
        body: `You ${outcome(last)} last month.`,
        tone: last.rate >= 0 ? "good" : "warn",
        score: Math.abs(last.rate) * last.earned * 0.1,
      });
    }
  }

  if (insights.length === 0) {
    const first = soFarSummary(txs, firstDay, today, categoryName);
    if (first) insights.push(first);
  }
  return insights.sort((a, b) => b.score - a.score);
}

/** Until there's something worth saying: plain totals since the first transaction, true from day one. */
function soFarSummary(txs: Tx[], firstDay: LocalDay, today: LocalDay, categoryName: (id: string) => string): Insight | null {
  const expenses = txs.filter((t) => t.type === "expense" && t.date <= today);
  if (expenses.length === 0) return null;
  const total = expenses.reduce((sum, t) => sum + t.amount, 0);
  const days = daysBetween(firstDay, today) + 1;
  const byCategory = new Map<string, number>();
  for (const t of expenses) if (t.categoryId !== UNRECORDED_ID) byCategory.set(t.categoryId ?? "", (byCategory.get(t.categoryId ?? "") ?? 0) + t.amount);
  const [topId, topAmount] = [...byCategory].reduce<[string, number] | [null, 0]>((max, c) => (c[1] > max[1] ? c : max), [null, 0]);
  const count = expenses.length === 1 ? "1 expense" : `${expenses.length} expenses`;
  const spent = days === 1 ? `${formatMoney(total)} spent today across ${count}.` : `${formatMoney(total)} spent across ${count} in ${days} days, about ${formatMoney(Math.round(total / days / 100) * 100)} a day.`;
  const top = topId !== null && byCategory.size > 1 ? ` Most went on ${topId ? categoryName(topId) : "Uncategorised"}: ${formatMoney(topAmount)}.` : "";
  return { kind: "so-far", title: "So far", body: spent + top, tone: "info", score: 0 };
}
