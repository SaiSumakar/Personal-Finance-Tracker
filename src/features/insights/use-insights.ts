import { container } from "@/di/container";
import { today as todayOf } from "@/domain/dates";
import { buildInsights, insightWindow, upcomingPayments } from "@/domain/insights";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

/** The ranked insights for this month and the regular payments coming up, across all accounts. Shared by Home and Insights. */
export function useInsights() {
  const cycleStartDay = useSettingsStore((s) => s.settings.cycleStartDay);
  return useLedgerQuery(async () => {
    const { transactionService, categoryService, budgetService } = container();
    const today = todayOf();
    const [transactions, categories, budgets] = await Promise.all([
      transactionService.list({ range: insightWindow(today, cycleStartDay), types: ["expense", "income"] }),
      categoryService.list({ includeArchived: true }),
      budgetService.byCategory(),
    ]);
    const names = new Map(categories.map((c) => [c.id, c.name]));
    const insights = buildInsights({
      transactions,
      today,
      startDay: cycleStartDay,
      budget: budgets.get(null) ?? null,
      categoryName: (id) => names.get(id) ?? "Uncategorised",
    });
    return { insights, upcoming: upcomingPayments(transactions, today) };
  }, `insights:${cycleStartDay}`);
}
