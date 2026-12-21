import { container } from "@/di/container";
import { today as todayOf } from "@/domain/dates";
import { buildInsights, insightWindow } from "@/domain/insights";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

/** The ranked insights for this month, across all accounts. Shared by Home and Insights. */
export function useInsights() {
  const cycleStartDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const caughtUpTo = useSettingsStore((s) => s.settings.caughtUpTo);
  return useLedgerQuery(async () => {
    const { transactionService, categoryService, budgetService, repeatingService } = container();
    const today = todayOf();
    const [transactions, categories, budgets, bills] = await Promise.all([
      transactionService.list({ range: insightWindow(today, cycleStartDay), types: ["expense", "income"] }),
      categoryService.list({ includeArchived: true }),
      budgetService.byCategory(),
      repeatingService.billsDue(today, cycleStartDay),
    ]);
    const names = new Map(categories.map((c) => [c.id, c.name]));
    return buildInsights({
      transactions,
      today,
      startDay: cycleStartDay,
      budget: budgets.get(null) ?? null,
      bills,
      caughtUpTo,
      categoryName: (id) => names.get(id) ?? "Uncategorised",
    });
  }, `insights:${cycleStartDay}:${caughtUpTo}`);
}
