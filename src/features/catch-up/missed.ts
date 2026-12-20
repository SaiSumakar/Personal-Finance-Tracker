import { HISTORY_DAYS } from "@/application/transaction.service";
import { missedDays, type MissedDays } from "@/domain/catch-up";
import { addDays, type LocalDay } from "@/domain/dates";
import type { HistoryItem } from "@/domain/quick-entry";

/** The gap to catch up on, from what `transactionService.history` and `oldestDate` return. */
export function findMissed(history: HistoryItem[], oldest: LocalDay | null, today: LocalDay, settledTo: LocalDay | null): MissedDays | null {
  const windowStart = addDays(today, -HISTORY_DAYS);
  return missedDays({ entries: history, windowStart, hasOlder: oldest !== null && oldest < windowStart, today, settledTo });
}
