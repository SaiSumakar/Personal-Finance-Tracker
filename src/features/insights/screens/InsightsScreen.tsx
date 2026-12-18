import { format } from "date-fns";
import { StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Card, SectionTitle } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { HatchedFill } from "@/components/HatchedFill";
import { Screen } from "@/components/Screen";
import { CardSkeleton, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { addDays, fromLocalDay, inRange, shiftPeriod, today, type Period } from "@/domain/dates";
import { cumulativeSpend, spendingByCategory, topSlices, totals } from "@/domain/summary";
import { ActiveFilters, FilterButton, FilterSheet, PeriodNav } from "@/features/activity/components/PeriodControls";
import { usePeriodFilters } from "@/features/activity/use-period-filters";
import { useFreshData, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs } from "@/features/ledger/use-refs";
import { radius, spacing, type, useColors } from "@/theme";

import { toCategoryRows } from "../category-rows";
import { CategoryBars } from "../components/CategoryBars";
import { InsightCard } from "../components/InsightCard";
import { TrendChart } from "../components/TrendChart";
import { useInsights } from "../use-insights";

/** Cards above the charts; the rest are noise. */
const MAX_CARDS = 3;
const FLOW_HEIGHT = 10;

const PERIOD_WORDS: Record<Period, [string, string]> = {
  week: ["This week", "Last week"],
  month: ["This month", "Last month"],
  year: ["This year", "Last year"],
};

/** "Where does my money go?" A few ranked insights, then charts that follow the filters. */
export function InsightsScreen() {
  const colors = useColors();
  const filters = usePeriodFilters();
  const { period, range, accountIds, categoryIds } = filters;
  const previousRange = shiftPeriod(period, range, -1, filters.navProps.startDay);

  const insights = useInsights();
  const refs = useRefs().data;
  const query = useLedgerQuery(
    () =>
      container().transactionService.list({
        range: { start: previousRange.start, end: range.end },
        types: ["expense", "income"],
        accountIds,
        categoryIds,
      }),
    JSON.stringify(["insights-charts", range, previousRange, accountIds, categoryIds]),
  );
  // Undefined while a new period or filter loads and its charts are built: skeletons then.
  const transactions = useFreshData(query);
  const ready = transactions !== undefined && refs !== undefined;

  const now = today();
  const current = transactions?.filter((t) => inRange(t.date, range)) ?? [];
  const bucket = period === "year" ? "month" : "day";
  const currentSeries = cumulativeSpend(current, range, bucket, inRange(now, range) ? now : undefined);
  const previousSeries = cumulativeSpend(transactions ?? [], previousRange, bucket);
  const sums = totals(current);
  const kept = sums.income > 0 ? (sums.income - sums.expense) / sums.income : null;
  const bars = refs ? toCategoryRows(topSlices(spendingByCategory(current), 8), period, refs, colors) : [];
  const pointLabel = (i: number) =>
    bucket === "month" ? format(fromLocalDay(range.start).setMonth(i), "MMM") : format(fromLocalDay(addDays(range.start, i)), "d MMM");
  const [currentName, previousName] = PERIOD_WORDS[period];
  const maxFlow = Math.max(sums.income, sums.expense, 1);

  return (
    <Screen title="Insights">
      {insights.data && insights.data.insights.length > 0 && (
        <View style={styles.cards}>
          <SectionTitle style={styles.section}>This month</SectionTitle>
          {insights.data.insights.slice(0, MAX_CARDS).map((insight) => (
            <InsightCard key={`${insight.kind}:${insight.categoryId ?? ""}`} insight={insight} />
          ))}
        </View>
      )}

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

      {!ready && (
        <Skeleton label="Loading charts" immediate>
          <CardSkeleton lines={1} tall={160} />
          <CardSkeleton lines={4} />
        </Skeleton>
      )}

      {ready && current.length === 0 ? (
        <EmptyState title="Nothing to chart here" body="No spending or income in this period with these filters." />
      ) : (
        ready && (
          <>
            <Card title="Are you spending faster?">
              <TrendChart
                current={currentSeries}
                previous={previousSeries}
                pointLabel={pointLabel}
                currentName={currentName}
                previousName={previousName}
              />
            </Card>

            <Card title="Where it went">
              {bars.length > 0 ? (
                <CategoryBars bars={bars} />
              ) : (
                <Text style={[type.body, { color: colors.inkMuted }]}>No spending in this period.</Text>
              )}
            </Card>

            <Card title="Money in and out">
              {(
                [
                  ["Received", sums.income, colors.income],
                  ["Spent", sums.expense, colors.ink],
                ] as const
              ).map(([label, value, color]) => (
                <View key={label} style={styles.flow}>
                  <View style={styles.flowHead}>
                    <Text style={[type.label, { color: colors.inkMuted }]}>{label}</Text>
                    <Amount value={value} role="label" />
                  </View>
                  <View style={[styles.track, { backgroundColor: colors.line }]}>
                    <HatchedFill id={`flow-${label}`} ratio={value / maxFlow} height={FLOW_HEIGHT} color={color} hatched={false} />
                  </View>
                </View>
              ))}
              {kept !== null && (
                <Text style={[type.body, { color: kept >= 0 ? colors.income : colors.danger }]}>
                  {kept >= 0
                    ? `You kept ${Math.round(kept * 100)}% of what came in.`
                    : `You spent ${Math.round(-kept * 100)}% more than came in.`}
                </Text>
              )}
            </Card>
          </>
        )
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cards: { marginBottom: spacing.md },
  section: { marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  controls: { marginHorizontal: spacing.lg, marginBottom: spacing.lg, gap: spacing.md },
  flow: { gap: spacing.xs },
  flowHead: { flexDirection: "row", justifyContent: "space-between" },
  track: { height: FLOW_HEIGHT, borderRadius: radius.pill, overflow: "hidden" },
});
