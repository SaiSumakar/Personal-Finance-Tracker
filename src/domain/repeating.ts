// Repeating payments: when they fall due, and which are settled already. Pure: no database.

import { addMonths, format } from "date-fns";

import { addDays, daysBetween, fromLocalDay, toLocalDay, type LocalDay } from "./dates";
import type { Repeat, RepeatingPayment, RepeatUnit } from "./entities/repeating";
import { noteKey, type Transaction } from "./entities/transaction";

/** A payment logged by hand counts when its amount is this close; further off, the payment stays due. */
const AMOUNT_TOLERANCE = 0.25;
/** At most this many days before its date can a payment be logged and still count for it. */
export const MAX_EARLY_DAYS = 7;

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

type Logged = Pick<Transaction, "type" | "amount" | "date" | "note"> & { repeatingId?: string | null };

/**
 * The dates up to and including `until` that still need paying, oldest first. A date is settled by
 * a payment logged by hand: same type and name, a close amount, and dated from a few days before
 * it until the next date's turn. One recorded through a repeating payment (`repeatingId`) has
 * already moved `nextDue`, so it never settles a second date. Stops after `limit` dates.
 */
export function openDates(payment: RepeatingPayment, logged: Logged[], until: LocalDay, limit = Infinity): LocalDay[] {
  const early = Math.min(MAX_EARLY_DAYS, Math.floor((payment.every * SHORTEST[payment.unit]) / 3));
  const name = noteKey(payment.name);
  const matches = logged.filter(
    (t) =>
      !t.repeatingId &&
      t.type === payment.type &&
      noteKey(t.note) === name &&
      Math.abs(t.amount - payment.amount) <= payment.amount * AMOUNT_TOLERANCE,
  );
  const open: LocalDay[] = [];
  for (let due = payment.nextDue; due <= until && open.length < limit; ) {
    const next = nextAfter(payment, due);
    const from = addDays(due, -early);
    const to = addDays(next, -early);
    if (!matches.some((t) => t.date >= from && t.date < to)) open.push(due);
    due = next;
  }
  return open;
}

/** The oldest date that still needs paying, however far off. */
export const firstOpen = (payment: RepeatingPayment, logged: Logged[]): LocalDay => openDates(payment, logged, "9999-12-31", 1)[0];

/** Whether a transaction is one of this payment's: recorded through it, or logged by hand under its name. */
export const belongsTo = (payment: Pick<RepeatingPayment, "id" | "type" | "name">, t: Logged): boolean =>
  t.repeatingId ? t.repeatingId === payment.id : t.type === payment.type && noteKey(t.note) === noteKey(payment.name);

export type Due = {
  payment: RepeatingPayment;
  due: LocalDay;
  /** Further dates that have also come round and still need paying. */
  more: number;
};

/**
 * What is due or comes up in the next `horizon` days, soonest first, one row a payment; late ones
 * stay until they are settled. `toPay` adds up every expense among those dates.
 */
export function comingUp(payments: RepeatingPayment[], logged: Logged[], today: LocalDay, horizon = 30): { items: Due[]; toPay: number } {
  const items: Due[] = [];
  let toPay = 0;
  for (const payment of payments) {
    if (payment.pausedAt) continue;
    const open = openDates(payment, logged, addDays(today, horizon));
    if (open.length === 0) continue;
    items.push({ payment, due: open[0], more: open.slice(1).filter((d) => d <= today).length });
    if (payment.type === "expense") toPay += open.length * payment.amount;
  }
  items.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : b.payment.amount - a.payment.amount));
  return { items, toPay };
}

const DAYS_A_MONTH = 365.25 / 12;

/** What the active repeating expenses come to in an average month, yearly ones spread out. */
export function monthlyCost(payments: RepeatingPayment[]): number {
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
