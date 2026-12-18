import { format } from "date-fns";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Card } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { CardSkeleton, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { addDays, fromLocalDay, inRange, periodRange, shiftPeriod, today, type DayRange, type Period } from "@/domain/dates";
import { cumulativeSpend, spendingByCategory, topSlices, totals } from "@/domain/summary";
import { ActiveFilters, FilterButton, FilterSheet, PeriodNav, toggleId } from "@/features/activity/components/PeriodControls";
import { useFreshData, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { paletteColor, radius, spacing, type, useColors } from "@/theme";

import { CategoryBars } from "../components/CategoryBars";
import { InsightCard } from "../components/InsightCard";
import { TrendChart } from "../components/TrendChart";
import { useInsights } from "../use-insights";

/** Cards above the charts; the rest are noise. */
const MAX_CARDS = 3;

const PERIOD_WORDS: Record<Period, [string, string]> = {
  week: ["This week", "Last week"],
  month: ["This month", "Last month"],
  year: ["This year", "Last year"],
};

/** "Where does my money go?" A few ranked insights, then charts that follow the filters. */
export function InsightsScreen() {
  const colors = useColors();
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const [period, setPeriod] = useState<Period>("month");
  const [range, setRange] = useState<DayRange>(() => periodRange("month", today(), startDay));
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  const insights = useInsights();
  const previousRange = shiftPeriod(period, range, -1, startDay);

  // Names, colors and budgets don't depend on the filters, so the filter sheet never blinks.
  const refs = useLedgerQuery(async () => {
    const { accountService, categoryService, budgetService } = container();
    const [accounts, categories, budgets] = await Promise.all([
      accountService.list({ includeArchived: true }),
      categoryService.list({ includeArchived: true }),
      budgetService.list(),
    ]);
    return { accounts, categories, budgets: new Map(budgets.map((b) => [b.categoryId, b.amount])) };
  }, "insights-refs").data;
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
  const data = transactions && refs ? { transactions, ...refs } : undefined;

  const now = today();
  const current = data?.transactions.filter((t) => inRange(t.date, range)) ?? [];
  const bucket = period === "year" ? "month" : "day";
  const currentSeries = cumulativeSpend(current, range, bucket, inRange(now, range) ? now : undefined);
  const previousSeries = cumulativeSpend(data?.transactions ?? [], previousRange, bucket);
  const sums = totals(current);
  const kept = sums.income > 0 ? (sums.income - sums.expense) / sums.income : null;
  const categories = new Map(refs?.categories.map((c) => [c.id, c]) ?? []);
  const bars = topSlices(spendingByCategory(current), 8).map((s) => {
    const category = s.categoryId ? categories.get(s.categoryId) : undefined;
    return {
      key: s.categoryId ?? "other",
      name: category?.name ?? "Other",
      color: category ? paletteColor(colors, category.colorIndex) : colors.inkMuted,
      amount: s.amount,
      budget: period === "month" && s.categoryId ? (data?.budgets.get(s.categoryId) ?? null) : null,
      onPress: s.categoryId
        ? () => router.navigate({ pathname: "/activity", params: { period, categoryId: s.categoryId! } })
        : undefined,
    };
  });
  const pointLabel = (i: number) =>
    bucket === "month" ? format(fromLocalDay(range.start).setMonth(i), "MMM") : format(fromLocalDay(addDays(range.start, i)), "d MMM");
  const [currentName, previousName] = PERIOD_WORDS[period];
  const maxFlow = Math.max(sums.income, sums.expense, 1);

  return (
    <Screen title="Insights">
      {insights.data && insights.data.insights.length > 0 && (
        <View style={styles.cards}>
          <Text style={[type.label, styles.section, { color: colors.inkMuted }]}>THIS MONTH</Text>
          {insights.data.insights.slice(0, MAX_CARDS).map((insight) => (
            <InsightCard key={`${insight.kind}:${insight.categoryId ?? ""}`} insight={insight} />
          ))}
        </View>
      )}

      <View style={styles.controls}>
        <PeriodNav
          period={period}
          range={range}
          startDay={startDay}
          onChange={(p, r) => {
            setPeriod(p);
            setRange(r);
          }}
          aside={<FilterButton count={accountIds.length + categoryIds.length} onPress={() => setShowFilters(true)} />}
        />
        <ActiveFilters
          filters={[
            ...accountIds.map((id) => ({
              key: `a:${id}`,
              label: refs?.accounts.find((a) => a.id === id)?.name ?? "Account",
              onRemove: () => setAccountIds(toggleId(accountIds, id)),
            })),
            ...categoryIds.map((id) => ({
              key: `c:${id}`,
              label: categories.get(id)?.name ?? "Category",
              onRemove: () => setCategoryIds(toggleId(categoryIds, id)),
            })),
          ]}
        />
      </View>
      <FilterSheet
        open={showFilters}
        onClose={() => setShowFilters(false)}
        accounts={refs?.accounts ?? []}
        categories={refs?.categories.filter((c) => c.kind === "expense") ?? []}
        accountIds={accountIds}
        categoryIds={categoryIds}
        onAccountIds={setAccountIds}
        onCategoryIds={setCategoryIds}
        onClear={() => {
          setAccountIds([]);
          setCategoryIds([]);
        }}
      />

      {!data && (
        <Skeleton label="Loading charts" immediate>
          <CardSkeleton lines={1} tall={160} />
          <CardSkeleton lines={4} />
        </Skeleton>
      )}

      {data && current.length === 0 ? (
        <EmptyState title="Nothing to chart here" body="No spending or income in this period with these filters." />
      ) : (
        data && (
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
                    <View style={[styles.fill, { width: `${(value / maxFlow) * 100}%`, backgroundColor: color }]} />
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
  section: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, letterSpacing: 0.6 },
  controls: { marginHorizontal: spacing.lg, marginBottom: spacing.lg, gap: spacing.md },
  flow: { gap: spacing.xs },
  flowHead: { flexDirection: "row", justifyContent: "space-between" },
  track: { height: 10, borderRadius: radius.pill, overflow: "hidden" },
  fill: { height: "100%" },
});
