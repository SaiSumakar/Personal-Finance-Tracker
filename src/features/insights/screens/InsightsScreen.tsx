import { format } from "date-fns";
import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { CardSkeleton, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { addDays, fromLocalDay, inRange, sameStretch, shiftPeriod, today, type DayRange } from "@/domain/dates";
import { cumulativeSpend, spendingByCategory, sumOf, topSlices, withBefore } from "@/domain/summary";
import { ActiveFilters, FilterButton, FilterSheet, PeriodNav, periodLabel } from "@/features/activity/components/PeriodControls";
import { usePeriodFilters } from "@/features/activity/use-period-filters";
import { useFreshData, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs } from "@/features/ledger/use-refs";
import { spacing, type, useColors } from "@/theme";

import { toCategoryRows } from "../category-rows";
import { CategoryBars } from "../components/CategoryBars";
import { FlowChart } from "../components/FlowChart";
import { InsightCard } from "../components/InsightCard";
import { TrendChart } from "../components/TrendChart";
import { useInsights } from "../use-insights";

/** Insights shown; the rest are noise. */
const MAX_INSIGHTS = 3;
/** Periods in the received and spent chart, the one on screen included. */
const FLOW_PERIODS = 6;

/** "Where does my money go?" Charts that follow the period and filters, then what's worth knowing this month. */
export function InsightsScreen() {
  const colors = useColors();
  const filters = usePeriodFilters();
  const { period, range, accountIds, categoryIds } = filters;
  const { startDay, onChange } = filters.navProps;

  // Oldest first; the last is the period on screen.
  const ranges: DayRange[] = [range];
  while (ranges.length < FLOW_PERIODS) ranges.unshift(shiftPeriod(period, ranges[0], -1, startDay));
  const previousRange = ranges[FLOW_PERIODS - 2];

  const insights = useInsights().data?.slice(0, MAX_INSIGHTS) ?? [];
  const refsQuery = useRefs();
  const refs = refsQuery.data;
  const query = useLedgerQuery(
    () =>
      container().transactionService.list({
        range: { start: ranges[0].start, end: range.end },
        types: ["expense", "income"],
        accountIds,
        categoryIds,
      }),
    JSON.stringify(["insights-charts", period, range, startDay, accountIds, categoryIds]),
  );
  // Undefined while a new period or filter loads and its charts are built: skeletons then.
  const transactions = useFreshData(query);
  const error = query.error ?? refsQuery.error;
  const ready = transactions !== undefined && refs !== undefined;

  const now = today();
  const running = inRange(now, range);
  const current = transactions?.filter((t) => inRange(t.date, range)) ?? [];
  // While the period is running, compare with the same stretch of the one before, not all of it.
  const stretch = sameStretch(period, range, previousRange, now);
  const earlier = transactions?.filter((t) => inRange(t.date, stretch)) ?? [];
  const before = sumOf(earlier, "expense");

  const name = (r: DayRange) => periodLabel(period, r, startDay);
  const currentName = running ? `This ${period}` : name(range);
  const previousName = running ? `Last ${period}` : name(previousRange);

  const bucket = period === "year" ? "month" : "day";
  const series = cumulativeSpend(current, range, bucket);
  const bars = refs
    ? toCategoryRows(
        withBefore(topSlices(spendingByCategory(current), 8, accountIds.length === 0 && period === "month" ? refs.budgets : undefined), spendingByCategory(earlier)),
        { period, day: range.start, accountIds },
        refs,
        colors,
      )
    : [];
  const pointLabel = (i: number) =>
    bucket === "month" ? format(fromLocalDay(range.start).setMonth(i), "MMM") : format(fromLocalDay(addDays(range.start, i)), "d MMM");

  const flowLabel = period === "year" ? "yyyy" : period === "month" && startDay === 1 ? "MMM" : "d MMM";
  const flows = ranges.map((r) => ({
    key: r.start,
    label: format(fromLocalDay(r.start), flowLabel),
    income: sumOf(transactions ?? [], "income", r),
    expense: sumOf(transactions ?? [], "expense", r),
    onPress: () => onChange(period, r),
  }));
  // Periods from before the first transaction say nothing.
  const firstFlow = flows.findIndex((f) => f.income > 0 || f.expense > 0);

  // Insights are about this month across every account, so they only show beside matching charts.
  const showInsights = insights.length > 0 && period === "month" && running && accountIds.length + categoryIds.length === 0;

  return (
    <Screen title="Insights">
      <View style={styles.controls}>
        <PeriodNav
          {...filters.navProps}
          aside={<FilterButton count={accountIds.length + categoryIds.length} onPress={filters.openFilters} />}
        />
        <ActiveFilters filters={filters.chips(refs)} />
      </View>
      <FilterSheet
        {...filters.sheetProps}
        accounts={refs?.accounts ?? []}
        categories={refs?.categories.filter((c) => c.kind === "expense") ?? []}
        onClear={filters.clear}
      />

      {error && <EmptyState title="Couldn't load your insights" body={error} />}
      {!ready && !error && (
        <Skeleton label="Loading charts" immediate>
          <CardSkeleton lines={1} tall={200} />
          <CardSkeleton lines={4} />
        </Skeleton>
      )}

      {ready && current.length === 0 && (
        <EmptyState title="Nothing to chart here" body="No spending or income in this period with these filters." />
      )}
      {ready && current.length > 0 && (
        <>
          <Card title="Are you spending faster?">
            <TrendChart
              current={running ? cumulativeSpend(current, range, bucket, now) : series}
              previous={cumulativeSpend(transactions, previousRange, bucket)}
              length={series.length}
              before={before}
              pointLabel={pointLabel}
              currentName={currentName}
              previousName={previousName}
              comparedWith={running ? `by this point last ${period}` : previousName}
            />
          </Card>

          <Card title="Where it went">
            {bars.length > 0 ? (
              <CategoryBars bars={bars} comparedWith={before === 0 ? null : running ? `this point last ${period}` : previousName} />
            ) : (
              <Text style={[type.body, { color: colors.inkMuted }]}>No spending in this period.</Text>
            )}
          </Card>

          {/* The category filter is spending only, so income would wrongly read as zero. */}
          {categoryIds.length === 0 && (
            <Card title="Are you keeping what you earn?">
              <FlowChart flows={flows.slice(firstFlow)} showKept={accountIds.length === 0} />
            </Card>
          )}
        </>
      )}

      {ready && showInsights && (
        <Card title="Worth knowing">
          {insights.map((insight) => (
            <InsightCard key={`${insight.kind}:${insight.categoryId ?? ""}`} insight={insight} compact />
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  controls: { marginHorizontal: spacing.lg, marginBottom: spacing.lg, gap: spacing.md },
});
