import { LayoutAnimationConfig } from "react-native-reanimated";

import { EmptyState } from "@/components/EmptyState";
import { Reflow } from "@/components/motion";
import { Screen } from "@/components/Screen";
import { CardSkeleton, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { today as todayOf, weekRange } from "@/domain/dates";
import { quickCards } from "@/domain/quick-entry";
import { budgetStatus, expenseByDay, pace, paceWindow } from "@/domain/summary";
import { CatchUpCard } from "@/features/catch-up/components/CatchUpCard";
import { findMissed } from "@/features/catch-up/missed";
import { InsightCard } from "@/features/insights/components/InsightCard";
import { useInsights } from "@/features/insights/use-insights";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { Suggestions } from "@/features/repeating/components/Suggestions";
import { useComingUp } from "@/features/repeating/use-coming-up";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

import { BalanceHeader } from "../components/BalanceHeader";
import { ComingUpCard } from "../components/ComingUpCard";
import { QuickCards } from "../components/QuickCards";
import { SafeToSpendCard } from "../components/SafeToSpendCard";
import { WeekCard } from "../components/WeekCard";
import { WhereItWentCard } from "../components/WhereItWentCard";

/**
 * "Am I okay this month, and where is my money going?" Balance and pace, one-tap repeats of
 * common purchases, what's safe to spend, this week, where it went, what's coming up, and the one insight worth reading. Individual
 * transactions live in Activity.
 */
export function HomeScreen() {
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const showQuickCards = useSettingsStore((s) => s.settings.showQuickCards);
  const caughtUpTo = useSettingsStore((s) => s.settings.caughtUpTo);
  const snoozedTo = useSettingsStore((s) => s.settings.catchUpSnoozedTo);
  const insights = useInsights().data;
  const comingUpQuery = useComingUp();
  const soon = comingUpQuery.data;
  // Coming up already lists regular payments, so Home's one insight is something else.
  // "So far" repeats what Home already shows.
  const top = insights?.find((i) => i.kind !== "recurring" && i.kind !== "so-far");

  const { data, error } = useLedgerQuery(async () => {
    const { accountService, categoryService, transactionService, budgetService, repeatingService } = container();
    const today = todayOf();
    const [accounts, categories, window, oldest, firstUsed, budgets, history, bills] = await Promise.all([
      accountService.list({ includeArchived: true }),
      categoryService.list(),
      transactionService.list({ range: paceWindow(today, startDay), types: ["expense"] }),
      transactionService.oldestDate(),
      transactionService.firstUsedDay(),
      budgetService.byCategory(),
      transactionService.history(today),
      repeatingService.billsDue(today, startDay),
    ]);
    // Archived items can't take new entries; their money still counts in the total.
    const open = accounts.filter((a) => !a.archivedAt);
    const active = new Set([...open, ...categories].map((x) => x.id));
    const usable = history.filter((t) => active.has(t.accountId) && t.categoryId && active.has(t.categoryId));
    const spending = pace(window, today, startDay);
    const overall = budgets.get(null);
    // The pace window starts at least a month back, so it always covers this week.
    const week = weekRange(today);
    return {
      accounts,
      open,
      categories,
      quick: quickCards(usable, new Date(), today),
      history,
      oldest,
      firstUsed,
      empty: oldest === null,
      spending,
      status: overall ? budgetStatus(overall, spending, today, startDay, bills) : null,
      week: { start: week.start, byDay: expenseByDay(window) },
      today,
    };
  }, `home:${startDay}`);

  const missed = data && !(snoozedTo && data.today < snoozedTo) ? findMissed(data.history, data.firstUsed, data.today, caughtUpTo) : null;

  const comingUp = soon ? (
    <ComingUpCard items={soon.items} toPay={soon.toPay} late={soon.late} today={soon.today}>
      {soon.suggestions.length > 0 && <Suggestions suggestions={soon.suggestions} nothingTracked={soon.nothingTracked} />}
    </ComingUpCard>
  ) : (
    comingUpQuery.error && <EmptyState title="Couldn't load what's coming up" body={comingUpQuery.error} />
  );

  return (
    <Screen title="Trace" showAdd>
      {error && !data && <EmptyState title="Couldn't load your money" body={error} />}
      {!data && !error && (
        <Skeleton label="Loading your money">
          <CardSkeleton lines={2} tall={44} />
          <CardSkeleton lines={2} tall={40} />
          <CardSkeleton lines={1} tall={72} />
        </Skeleton>
      )}
      {data && (
        <>
          <BalanceHeader accounts={data.accounts} spent={data.spending.spent} />
          {data.empty ? (
            <>
              <EmptyState title="Add your first expense" body="Tap add, type the amount, pick a category. That's it." />
              {comingUp}
            </>
          ) : (
            // Cards that come and go (catch-up, quick cards, the insight) fade, and the rest slide into place.
            <LayoutAnimationConfig skipEntering skipExiting>
              {missed && (
                <Reflow key="catch-up">
                  <CatchUpCard missed={missed} today={data.today} />
                </Reflow>
              )}
              {showQuickCards && (
                <Reflow key="quick">
                  <QuickCards cards={data.quick} accounts={data.open} categories={data.categories} />
                </Reflow>
              )}
              <Reflow key="safe">
                <SafeToSpendCard status={data.status} />
              </Reflow>
              <Reflow key="week">
                <WeekCard start={data.week.start} today={data.today} byDay={data.week.byDay} />
              </Reflow>
              <Reflow key="where">
                <WhereItWentCard />
              </Reflow>
              {comingUp && <Reflow key="coming-up">{comingUp}</Reflow>}
              {top && (
                <Reflow key="insight">
                  <InsightCard insight={top} />
                </Reflow>
              )}
            </LayoutAnimationConfig>
          )}
        </>
      )}
    </Screen>
  );
}
