import { container } from "@/di/container";
import { today as todayOf } from "@/domain/dates";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

/** What is due soon, and what looks like it repeats but isn't tracked. */
export function useComingUp() {
  const ignored = useSettingsStore((s) => s.settings.ignoredRepeats);
  return useLedgerQuery(async () => {
    const { repeatingService } = container();
    const today = todayOf();
    const [soon, found] = await Promise.all([repeatingService.comingUp(today), repeatingService.suggestions(today, ignored)]);
    return { ...soon, ...found, today };
  }, `coming-up:${JSON.stringify(ignored)}`);
}
