import { HISTORY_DAYS } from "@/application/transaction.service";
import { missedDays, type MissedDays } from "@/domain/catch-up";
import { addDays, type LocalDay } from "@/domain/dates";
import type { HistoryItem } from "@/domain/quick-entry";

/** The gap to catch up on. `firstUsed` is the day the oldest live entry was made (not dated): when Trace was first used. */
export function findMissed(history: HistoryItem[], firstUsed: LocalDay | null, today: LocalDay, settledTo: LocalDay | null): MissedDays | null {
  const windowStart = addDays(today, -HISTORY_DAYS);
  return missedDays({ entries: history, windowStart, hasOlder: firstUsed !== null && firstUsed < windowStart, today, settledTo });
}
