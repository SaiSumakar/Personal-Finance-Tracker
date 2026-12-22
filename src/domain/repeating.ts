// Repeating payments: when they fall due, and which are settled already. Pure: no database.

import { addMonths, format } from "date-fns";

import { addDays, daysBetween, fromLocalDay, toLocalDay, type DayRange, type LocalDay } from "./dates";
import type { Repeat, RepeatingPayment, RepeatUnit } from "./entities/repeating";
import { noteKey, type Transaction } from "./entities/transaction";

/** An entry with the same name is linked without asking when its amount is this close. */
const AMOUNT_TOLERANCE = 0.25;
/** The most a payment can be ahead of its date and still count for it. */
const MAX_EARLY_DAYS = 7;

const SHORTEST: Record<RepeatUnit, number> = { day: 1, week: 7, month: 28, year: 365 };
const LONGEST: Record<RepeatUnit, number> = { day: 1, week: 7, month: 31, year: 366 };

/** The `n`th date, counted from the first (0). A day the month lacks becomes its last day. */
function occurrence({ unit, every, start }: Repeat, n: number): LocalDay {
  if (unit === "day" || unit === "week") return addDays(start, n * every * SHORTEST[unit]);
  return toLocalDay(addMonths(fromLocalDay(start), n * every * (unit === "year" ? 12 : 1)));
}

/** The first date on or after `day`. */
export function nextFrom(repeat: Repeat, day: LocalDay): LocalDay {
  // The longest possible gap never overshoots, so only a few steps are left to walk.
  let n = Math.max(0, Math.floor(daysBetween(repeat.start, day) / (repeat.every * LONGEST[repeat.unit])));
  while (occurrence(repeat, n) < day) n++;
  return occurrence(repeat, n);
}

/** The date after `due`. */
export const nextAfter = (repeat: Repeat, due: LocalDay): LocalDay => nextFrom(repeat, addDays(due, 1));

/** Where a paused payment picks up: no backlog, and never a date that was already paid or skipped. */
export function resumeFrom(payment: Repeat & Pick<RepeatingPayment, "nextDue">, today: LocalDay): LocalDay {
  const next = nextFrom(payment, today);
  return next > payment.nextDue ? next : payment.nextDue;
}

/** Which date of which repeating payment a transaction pays. */
export type Link = { repeatingId: string; repeatingDue: LocalDay };

/** How many days before its date a payment can be made and still count for it. */
const earlyDays = ({ unit, every }: Pick<Repeat, "unit" | "every">) => Math.min(MAX_EARLY_DAYS, Math.floor((every * SHORTEST[unit]) / 3));

/** The dates from `nextDue` up to and including `until` that no transaction pays, oldest first. Stops after `limit`. */
export function openDates(payment: RepeatingPayment, links: Link[], until: LocalDay, limit = Infinity): LocalDay[] {
  const paid = new Set(links.filter((l) => l.repeatingId === payment.id).map((l) => l.repeatingDue));
  const open: LocalDay[] = [];
  for (let due = payment.nextDue; due <= until && open.length < limit; due = nextAfter(payment, due)) if (!paid.has(due)) open.push(due);
  return open;
}

/** The oldest date that still needs paying, however far off. */
export const firstOpen = (payment: RepeatingPayment, links: Link[]): LocalDay => openDates(payment, links, "9999-12-31", 1)[0];

type Entry = Pick<Transaction, "type" | "amount" | "date" | "note">;

/**
 * The payment and date an entry looks like: same type and name. Its own day if that is open,
 * otherwise the oldest open date, up to a few days ahead. Only a suggestion, whatever the amount:
 * once saved, the link decides.
 */
export function matchEntry(payments: RepeatingPayment[], links: Link[], entry: Omit<Entry, "amount">): { payment: RepeatingPayment; due: LocalDay } | null {
  const name = noteKey(entry.note);
  const payment = name ? payments.find((p) => !p.pausedAt && p.type === entry.type && noteKey(p.name) === name) : undefined;
  if (!payment) return null;
  const open = openDates(payment, links, addDays(entry.date, earlyDays(payment)));
  const due = open.includes(entry.date) ? entry.date : open[0];
  return due ? { payment, due } : null;
}

/** The link to store without asking: a match whose amount is close too. */
export function linkFor(payments: RepeatingPayment[], links: Link[], entry: Entry): Link | null {
  const match = matchEntry(payments, links, entry);
  if (!match || Math.abs(entry.amount - match.payment.amount) > match.payment.amount * AMOUNT_TOLERANCE) return null;
  return { repeatingId: match.payment.id, repeatingDue: match.due };
}

/** `linkFor` over entries that have no link yet, oldest first. */
export function linksFor<T extends Entry & { id: string; repeatingId: string | null }>(payments: RepeatingPayment[], links: Link[], entries: T[]): (Link & { id: string })[] {
  const found: (Link & { id: string })[] = [];
  for (const entry of [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const link = entry.repeatingId ? null : linkFor(payments, [...links, ...found], entry);
    if (link) found.push({ id: entry.id, ...link });
  }
  return found;
}

/**
 * An expense added by hand that could be the payment for `due`: same type and name, any amount,
 * from a few days before `due` on. The nearest one.
 */
export function lookalike<T extends Entry & { repeatingId: string | null }>(payment: RepeatingPayment, due: LocalDay, entries: T[]): T | null {
  const from = lookFrom(payment, due);
  const away = (t: T) => Math.abs(daysBetween(due, t.date));
  return entries
    .filter((t) => !t.repeatingId && t.type === payment.type && t.date >= from && noteKey(t.note) === noteKey(payment.name))
    .reduce<T | null>((best, t) => (!best || away(t) < away(best) ? t : best), null);
}

/** The first day a payment for `due` can be dated. */
export const lookFrom = (payment: Pick<Repeat, "unit" | "every">, due: LocalDay): LocalDay => addDays(due, -earlyDays(payment));

/** For its history list only: linked to it, or from before it was tracked and under its name. */
export const belongsTo = (payment: Pick<RepeatingPayment, "id" | "type" | "name" | "nextDue">, t: Pick<Transaction, "type" | "note" | "date" | "repeatingId">): boolean =>
  t.repeatingId ? t.repeatingId === payment.id : t.type === payment.type && t.date < payment.nextDue && noteKey(t.note) === noteKey(payment.name);

export type Due = {
  payment: RepeatingPayment;
  due: LocalDay;
  /** Further dates that have also come round and still need paying. */
  more: number;
};

/**
 * What is due or comes up in the next `horizon` days (today is the first), soonest first, one row a payment; late ones
 * stay until they are settled. `late` adds up the expenses due before today, `toPay` those due today or later.
 */
export function comingUp(payments: RepeatingPayment[], links: Link[], today: LocalDay, horizon = 30): { items: Due[]; toPay: number; late: number } {
  const items: Due[] = [];
  let toPay = 0;
  let late = 0;
  for (const payment of payments) {
    if (payment.pausedAt) continue;
    const open = openDates(payment, links, addDays(today, horizon - 1));
    if (open.length === 0) continue;
    items.push({ payment, due: open[0], more: open.slice(1).filter((d) => d <= today).length });
    if (payment.type !== "expense") continue;
    const overdue = open.filter((d) => d < today).length;
    late += overdue * payment.amount;
    toPay += (open.length - overdue) * payment.amount;
  }
  items.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : b.payment.amount - a.payment.amount));
  return { items, toPay, late };
}

export type Bill = { due: LocalDay; amount: number };

/** Expenses that fall due before `range` ends and aren't paid yet, late ones from earlier months included. */
export function billsDue(payments: RepeatingPayment[], links: Link[], range: DayRange): Bill[] {
  return payments
    .filter((p) => p.type === "expense" && !p.pausedAt)
    .flatMap((p) => openDates(p, links, addDays(range.end, -1)).map((due) => ({ due, amount: p.amount })));
}

const DAYS_A_MONTH = 365.25 / 12;

/** What the active repeating expenses come to in an average month, yearly ones spread out. */
export function monthlyCost(payments: Pick<RepeatingPayment, "type" | "amount" | "unit" | "every" | "pausedAt">[]): number {
  const timesAMonth = { day: DAYS_A_MONTH, week: DAYS_A_MONTH / 7, month: 1, year: 1 / 12 };
  return Math.round(
    payments
      .filter((p) => p.type === "expense" && !p.pausedAt)
      .reduce((sum, p) => sum + (p.amount * timesAMonth[p.unit]) / p.every, 0),
  );
}

/** "Every month", "Every 28 days". */
export const repeatLabel = ({ unit, every }: Pick<Repeat, "unit" | "every">) => (every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`);

/** The day it falls on: "On Mondays", "On the 21st", "On 21 December". "" for a gap of its own. */
export function repeatOn({ unit, every, start }: Repeat): string {
  if (every !== 1 || unit === "day") return "";
  const date = fromLocalDay(start);
  if (unit === "week") return `On ${format(date, "EEEE")}s`;
  if (unit === "year") return `On ${format(date, "d MMMM")}`;
  return `On the ${format(date, "do")}${date.getDate() > 28 ? ", or the last day" : ""}`;
}
