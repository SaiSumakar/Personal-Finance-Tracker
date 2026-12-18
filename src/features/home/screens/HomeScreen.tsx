import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { CardSkeleton, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { today as todayOf, weekRange } from "@/domain/dates";
import { OVERALL_BUDGET_ID } from "@/domain/entities/budget";
import { budgetStatus, expenseByDay, pace, paceWindow } from "@/domain/summary";
import { InsightCard } from "@/features/insights/components/InsightCard";
import { useInsights } from "@/features/insights/use-insights";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

import { BalanceHeader } from "../components/BalanceHeader";
import { ComingUpCard } from "../components/ComingUpCard";
import { SafeToSpendCard } from "../components/SafeToSpendCard";
import { WeekCard } from "../components/WeekCard";
import { WhereItWentCard } from "../components/WhereItWentCard";

/**
 * "Am I okay this month, and where is my money going?" Balance and pace, what's safe to spend,
 * this week, where it went, what's coming up, and the one insight worth reading. Individual
 * transactions live in Activity.
 */
export function HomeScreen() {
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const insights = useInsights().data;
  // Coming up already lists regular payments, so Home's one insight is something else.
  const top = insights?.insights.find((i) => i.kind !== "recurring");

  const { data } = useLedgerQuery(async () => {
    const { accountService, transactionService, budgetService } = container();
    const today = todayOf();
    const [accounts, window, any, budgets] = await Promise.all([
      accountService.list(),
      transactionService.list({ range: paceWindow(today, startDay), types: ["expense"] }),
      transactionService.list({ limit: 1 }),
      budgetService.list(),
    ]);
    const spending = pace(window, today, startDay);
    const overall = budgets.find((b) => b.id === OVERALL_BUDGET_ID);
    // The pace window starts at least a month back, so it always covers this week.
    const week = weekRange(today);
    return {
      accounts,
      empty: any.length === 0,
      spending,
      status: overall ? budgetStatus(overall.amount, spending.spent, today, startDay) : null,
      week: { start: week.start, byDay: expenseByDay(window) },
      today,
    };
  }, `home:${startDay}`);

  return (
    <Screen title="Trace" showAdd>
      {!data && (
        <Skeleton label="Loading your money">
          <CardSkeleton lines={2} tall={44} />
          <CardSkeleton lines={2} tall={40} />
          <CardSkeleton lines={1} tall={72} />
        </Skeleton>
      )}
      {data && (
        <>
          <BalanceHeader accounts={data.accounts} spent={data.spending.spent} previous={data.spending.previous} />
          {data.empty ? (
            <EmptyState title="Add your first expense" body="Tap add, type the amount, pick a category. That's it." />
          ) : (
            <>
              <SafeToSpendCard status={data.status} />
              <WeekCard start={data.week.start} today={data.today} byDay={data.week.byDay} />
              <WhereItWentCard />
              <ComingUpCard upcoming={insights?.upcoming ?? []} today={data.today} />
              {top && <InsightCard insight={top} />}
            </>
          )}
        </>
      )}
    </Screen>
  );
}
