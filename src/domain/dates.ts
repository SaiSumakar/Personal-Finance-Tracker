// Transactions are dated by the person's local calendar day, stored as "YYYY-MM-DD".
// Every range is half-open: start is included, end is not. Never use toISOString for days:
// it converts to UTC and moves late-evening entries in India to the previous day.

export type LocalDay = string;

/** A period of days: `start` included, `end` excluded. */
export type DayRange = { start: LocalDay; end: LocalDay };

const pad = (n: number) => String(n).padStart(2, "0");

export function toLocalDay(date: Date): LocalDay {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function today(now: Date = new Date()): LocalDay {
  return toLocalDay(now);
}

/** Local midnight of `day`. */
export function fromLocalDay(day: LocalDay): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** True for a real calendar day in "YYYY-MM-DD" form (rejects 2026-02-30). */
export function isLocalDay(value: unknown): value is LocalDay {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && toLocalDay(fromLocalDay(value)) === value;
}

export function addDays(day: LocalDay, days: number): LocalDay {
  const date = fromLocalDay(day);
  return toLocalDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: LocalDay, to: LocalDay): number {
  // Date.UTC sidesteps daylight-saving hours in zones that have them.
  const utc = (day: LocalDay) => {
    const [y, m, d] = day.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

export function inRange(day: LocalDay, range: DayRange): boolean {
  return day >= range.start && day < range.end;
}

/** Monday-to-Sunday week containing `day`. */
export function weekRange(day: LocalDay): DayRange {
  const weekday = (fromLocalDay(day).getDay() + 6) % 7; // Monday = 0
  const start = addDays(day, -weekday);
  return { start, end: addDays(start, 7) };
}

/** Day of the month a budget cycle starts on (e.g. salary day). Capped at 28 so every month has it. */
export function clampCycleStartDay(startDay: number): number {
  return Math.min(28, Math.max(1, Math.trunc(startDay) || 1));
}

/** The budget cycle containing `day`, starting on `startDay` of a month (1 = calendar month). */
export function cycleRange(day: LocalDay, startDay = 1): DayRange {
  const s = clampCycleStartDay(startDay);
  const [y, m, d] = day.split("-").map(Number);
  const startMonth = d >= s ? m - 1 : m - 2; // zero-based; Date normalises -1 to December of last year
  return {
    start: toLocalDay(new Date(y, startMonth, s)),
    end: toLocalDay(new Date(y, startMonth + 1, s)),
  };
}

/** The cycle just before the one containing `day`. */
export function previousCycleRange(day: LocalDay, startDay = 1): DayRange {
  return cycleRange(addDays(cycleRange(day, startDay).start, -1), startDay);
}

export function yearRange(day: LocalDay): DayRange {
  const y = Number(day.slice(0, 4));
  return { start: `${y}-01-01`, end: `${y + 1}-01-01` };
}

/** Days left in the cycle, counting today. */
export function daysLeftInCycle(day: LocalDay, startDay = 1): number {
  return daysBetween(day, cycleRange(day, startDay).end);
}

export type Period = "week" | "month" | "year";

/** The week, budget month or year containing `day`. */
export function periodRange(period: Period, day: LocalDay, startDay = 1): DayRange {
  if (period === "week") return weekRange(day);
  if (period === "year") return yearRange(day);
  return cycleRange(day, startDay);
}

/** The same kind of period just before (`step` -1) or after (`step` 1) `range`. */
export function shiftPeriod(period: Period, range: DayRange, step: -1 | 1, startDay = 1): DayRange {
  return periodRange(period, step < 0 ? addDays(range.start, -1) : range.end, startDay);
}
