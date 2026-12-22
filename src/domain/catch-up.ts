// "Catch up in a minute": when days were missed, and what to do with money nobody can place.

import { format } from "date-fns";

import { addDays, cycleRange, daysBetween, fromLocalDay, toLocalDay, type LocalDay } from "./dates";
import { formatMoney } from "./money";

/** The category for leftover money from a balance check. A fixed id, so renaming it changes nothing. */
export const UNRECORDED_ID = "unrecorded";

type Entry = { date: LocalDay; createdAt: Date };

/** Days in a row with nothing recorded; both ends included. */
export type MissedDays = {
  first: LocalDay;
  last: LocalDay;
  count: number;
  /** Too long to remember day by day: ask for bills and big purchases only. */
  long: boolean;
};

const LONG_GAP = 14;
/** The wait before asking: the usual quiet spell plus this. */
const PATIENCE = 2;
const MAX_WAIT = 10;
/** With fewer recorded days than this, there is no habit to learn from yet. */
const MIN_RECORDED_DAYS = 5;
const DEFAULT_WAIT = 3;
/** People often log today's purchase before they catch up, so a gap stays open this many recorded days. */
const STILL_OPEN = 2;

/** Nine out of ten quiet spells are this long or shorter. */
function usualQuietSpell(recorded: LocalDay[]): number {
  const spells = recorded.slice(1).map((day, i) => daysBetween(recorded[i], day) - 1).sort((a, b) => a - b);
  return spells[Math.ceil(spells.length * 0.9) - 1];
}

/** How many quiet days in a row look like missed ones, for someone who recorded on these days. */
const waitFor = (recorded: LocalDay[]) => (recorded.length < MIN_RECORDED_DAYS ? DEFAULT_WAIT : Math.min(MAX_WAIT, usualQuietSpell(recorded) + PATIENCE));

/**
 * Days before `today` with nothing recorded where money may still have been spent: quiet spells long
 * enough to look missed that weren't caught up on, very long ones, and ones that ended in unrecorded money.
 */
export function unloggedDays(entries: { date: LocalDay; createdAt?: Date; categoryId: string | null }[], today: LocalDay, settledTo: LocalDay | null): Set<LocalDay> {
  const recorded = [...new Set(entries.flatMap((e) => (e.createdAt ? [e.date, toLocalDay(e.createdAt)] : [e.date])))].filter((day) => day < today).sort();
  const wait = waitFor(recorded);
  const leftover = new Set(entries.filter((e) => e.categoryId === UNRECORDED_ID).map((e) => e.date));
  const unlogged = new Set<LocalDay>();
  recorded.forEach((from, i) => {
    const to = recorded[i + 1] ?? today;
    const count = daysBetween(from, to) - 1;
    const always = count > LONG_GAP || leftover.has(to);
    if (count < wait && !always) return;
    for (let day = addDays(from, 1); day < to; day = addDays(day, 1)) if (always || !settledTo || day > settledTo) unlogged.add(day);
  });
  return unlogged;
}

/**
 * The gap worth catching up on, or null. A day counts as recorded when something is dated on it or
 * was entered on it; today never counts as missed. How long a gap must be depends on how often
 * this person usually records. `windowStart` is the first day `entries` covers.
 */
export function missedDays(input: {
  entries: Entry[];
  windowStart: LocalDay;
  /** Anything recorded before the window? */
  hasOlder: boolean;
  today: LocalDay;
  /** Days up to here are dealt with (caught up, or marked as no spending). */
  settledTo: LocalDay | null;
}): MissedDays | null {
  const { entries, windowStart, hasOlder, today, settledTo } = input;
  const set = new Set<LocalDay>();
  for (const e of entries) for (const day of [e.date, toLocalDay(e.createdAt)]) if (day >= windowStart && day < today) set.add(day);
  const recorded = [...set].sort();
  if (recorded.length === 0 && !hasOlder) return null;

  let last = addDays(today, -1);
  for (let i = 0; i < STILL_OPEN && set.has(last); i++) last = addDays(last, -1);
  if (set.has(last)) return null;

  const before = recorded.filter((day) => day < last);
  // Nothing recorded before the gap and nothing older: those days came before Trace was used.
  if (before.length === 0 && !hasOlder) return null;
  let first = before.length > 0 ? addDays(before[before.length - 1], 1) : windowStart;
  if (settledTo && settledTo >= first) first = addDays(settledTo, 1);

  const count = daysBetween(first, last) + 1;
  const wait = waitFor(before);
  return count >= wait ? { first, last, count, long: count > LONG_GAP } : null;
}

/**
 * Leftover money for the days `first` to `last`, one part per budget month by its share of days,
 * so each month's total stays fair. Whole rupees, the rest in the last part; parts add up exactly.
 */
export function splitByMonth(amount: number, first: LocalDay, last: LocalDay, startDay: number): { amount: number; date: LocalDay }[] {
  const days = daysBetween(first, last) + 1;
  const parts: { amount: number; date: LocalDay }[] = [];
  let left = amount;
  for (let from = first; from <= last; ) {
    const end = addDays(cycleRange(from, startDay).end, -1);
    const date = end < last ? end : last;
    const share = date === last ? left : Math.floor((amount * (daysBetween(from, date) + 1)) / days / 100) * 100;
    if (share > 0) parts.push({ amount: share, date });
    left -= share;
    from = addDays(date, 1);
  }
  return parts;
}

/**
 * The unrecorded money a forgotten expense on `date` is already part of: every leftover dated on or
 * after it, oldest first (one balance check can leave a part per month). Adding the expense without
 * taking it from there would count it twice. A balance check counts every expense left out before
 * it, so one dated before the gap still belongs there; one dated before the account's balance was
 * typed in (`balanceAsOf`) is inside that balance instead, so it is part of no leftover.
 */
export function unrecordedFor<T extends { accountId: string; date: LocalDay }>(
  unrecorded: T[],
  accountId: string | null,
  date: LocalDay,
  balanceAsOf?: LocalDay | null,
): T[] {
  if (balanceAsOf && date < balanceAsOf) return [];
  return unrecorded.filter((u) => u.accountId === accountId && u.date >= date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Said after an expense was taken from unrecorded money: which days' unrecorded money it was already
 * part of, and whether any more than that left the balance now. `from`: the days of the entries taken.
 */
export function takenMessage(taken: { amount: number; from: LocalDay[]; extra: number; left: number }, what: string): string {
  const { amount, extra, left } = taken;
  const days = [...new Set(taken.from)].map((day) => format(fromLocalDay(day), "d MMM")).join(", ");
  const head = `${formatMoney(amount)} · ${what}.`;
  if (extra > 0) return `${head} ${formatMoney(amount - extra)} of it was already in Unrecorded (${days}); the other ${formatMoney(extra)} came off the balance`;
  return `${head} Already in Unrecorded (${days}), so the balance stays. ${left > 0 ? `${formatMoney(left)} still unrecorded` : "Nothing left unrecorded"}`;
}
