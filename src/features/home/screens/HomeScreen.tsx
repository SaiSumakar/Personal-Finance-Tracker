import { router } from "expo-router";
import { Group, ListRow } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { container } from "@/di/container";
import { today as todayOf } from "@/domain/dates";
import { OVERALL_BUDGET_ID } from "@/domain/entities/budget";
import { shouldRemindBackup } from "@/domain/backup";
import { budgetStatus, pace, paceWindow } from "@/domain/summary";
import { TransactionRow } from "@/features/activity/components/TransactionRow";
import { InsightCard } from "@/features/insights/components/InsightCard";
import { useInsights } from "@/features/insights/use-insights";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

import { BackupReminder } from "../components/BackupReminder";
import { BalanceHeader } from "../components/BalanceHeader";
import { SafeToSpendCard } from "../components/SafeToSpendCard";
import { WhereItWentCard } from "../components/WhereItWentCard";

const RECENT = 5;

/** "Am I okay this month?" Balance, pace, where money went, what is safe to spend, recent entries. */
export function HomeScreen() {
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const lastBackupAt = useSettingsStore((s) => s.settings.lastBackupAt);
  // Home shows only the single most important insight; the Insights tab has the rest.
  const top = useInsights().data?.[0];

  const { data } = useLedgerQuery(async () => {
    const { accountService, transactionService, categoryService, budgetService } = container();
    const today = todayOf();
    const [accounts, recentWindow, recent, categories, budgets, oldest] = await Promise.all([
      accountService.list({ includeArchived: true }),
      transactionService.list({ range: paceWindow(today, startDay), types: ["expense"] }),
      transactionService.list({ limit: RECENT }),
      categoryService.list({ includeArchived: true }),
      budgetService.list(),
      transactionService.oldestDate(),
    ]);
    const spending = pace(recentWindow, today, startDay);
    const overall = budgets.find((b) => b.id === OVERALL_BUDGET_ID);
    return {
      active: accounts.filter((a) => !a.archivedAt),
      accounts: new Map(accounts.map((a) => [a.id, a])),
      categories: new Map(categories.map((c) => [c.id, c])),
      recent,
      spending,
      status: overall ? budgetStatus(overall.amount, spending.spent, today, startDay) : null,
      oldest,
      today,
    };
  }, `home:${startDay}`);

  return (
    <Screen title="Trace" showAdd>
      {data && (
        <>
          <BalanceHeader accounts={data.active} spent={data.spending.spent} previous={data.spending.previous} />
          {shouldRemindBackup(lastBackupAt, data.oldest, data.today) && <BackupReminder neverBackedUp={!lastBackupAt} />}
          {data.recent.length === 0 ? (
            <EmptyState title="Add your first expense" body="Tap add, type the amount, pick a category. That's it." />
          ) : (
            <>
              <WhereItWentCard />
              <SafeToSpendCard status={data.status} />
              {top && <InsightCard insight={top} />}
              <Group title="Recent">
                {data.recent.map((t) => (
                  <TransactionRow key={t.id} transaction={t} accounts={data.accounts} categories={data.categories} />
                ))}
                <ListRow title="See all activity" onPress={() => router.navigate("/activity")} />
              </Group>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

