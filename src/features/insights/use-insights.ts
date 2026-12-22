import { container } from "@/di/container";
import { today as todayOf } from "@/domain/dates";
import { noteKey } from "@/domain/entities/transaction";
import { buildInsights, insightWindow } from "@/domain/insights";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

/** The ranked insights for this month, across all accounts. Shared by Home and Insights. */
export function useInsights() {
  const cycleStartDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const caughtUpTo = useSettingsStore((s) => s.settings.caughtUpTo);
  const ignored = useSettingsStore((s) => s.settings.ignoredRepeats);
  return useLedgerQuery(async () => {
    const { transactionService, categoryService, budgetService, repeatingService } = container();
    const today = todayOf();
    const [transactions, categories, budgets, bills, tracked] = await Promise.all([
      transactionService.list({ range: insightWindow(today, cycleStartDay), types: ["expense", "income"] }),
      categoryService.list({ includeArchived: true }),
      budgetService.byCategory(),
      repeatingService.billsDue(today, cycleStartDay),
      repeatingService.list(),
    ]);
    const names = new Map(categories.map((c) => [c.id, c.name]));
    return buildInsights({
      transactions,
      today,
      startDay: cycleStartDay,
      budget: budgets.get(null) ?? null,
      bills,
      caughtUpTo,
      skip: new Set([...ignored, ...tracked.filter((p) => p.type === "expense").map((p) => noteKey(p.name))]),
      categoryName: (id) => names.get(id) ?? "Uncategorised",
    });
  }, `insights:${cycleStartDay}:${caughtUpTo}:${JSON.stringify(ignored)}`);
}
