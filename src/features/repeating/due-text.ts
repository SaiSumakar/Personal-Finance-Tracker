import { format } from "date-fns";

import { daysBetween, fromLocalDay, type LocalDay } from "@/domain/dates";

/** "5 Jan" (with the year when it's far off), "Due today", "Late since 5 Dec". */
export function dueText(due: LocalDay, today: LocalDay): string {
  if (due === today) return "Due today";
  const date = format(fromLocalDay(due), Math.abs(daysBetween(today, due)) > 180 ? "d MMM yyyy" : "d MMM");
  return due < today ? `Late since ${date}` : date;
}
