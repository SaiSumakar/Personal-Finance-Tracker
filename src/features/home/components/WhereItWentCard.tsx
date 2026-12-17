import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Card, Segmented } from "@/components/controls";
import { Donut } from "@/components/Donut";
import { container } from "@/di/container";
import { periodRange, today, type Period } from "@/domain/dates";
import { spendingByCategory, topSlices } from "@/domain/summary";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { paletteColor, spacing, type, useColors } from "@/theme";

const PERIODS = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
] as const;

/** Spending by category for the period: a donut and a tappable legend (tap opens Activity). */
export function WhereItWentCard() {
  const colors = useColors();
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const [period, setPeriod] = useState<Period>("month");
  // With large system text the legend needs the full width, so the donut moves above it.
  const stacked = useWindowDimensions().fontScale > 1.15;

  const { data } = useLedgerQuery(async () => {
    const { transactionService, categoryService, budgetService } = container();
    const [txs, categories, budgets] = await Promise.all([
      transactionService.list({ range: periodRange(period, today(), startDay), types: ["expense"] }),
      categoryService.list({ kind: "expense", includeArchived: true }),
      budgetService.list(),
    ]);
    return {
      slices: topSlices(spendingByCategory(txs)),
      categories: new Map(categories.map((c) => [c.id, c])),
      budgets: new Map(budgets.map((b) => [b.categoryId, b.amount])),
    };
  }, `where:${period}:${startDay}`);

  const total = data?.slices.reduce((t, s) => t + s.amount, 0) ?? 0;
  const rows = (data?.slices ?? []).map((s) => {
    const category = s.categoryId ? data?.categories.get(s.categoryId) : undefined;
    return {
      ...s,
      name: category?.name ?? "Other",
      color: category ? paletteColor(colors, category.colorIndex) : colors.inkMuted,
      // Category budgets are monthly, so they only apply to the month view.
      budget: period === "month" && s.categoryId ? (data?.budgets.get(s.categoryId) ?? null) : null,
    };
  });

  return (
    <Card title="Where it went">
      <Segmented options={PERIODS} value={period} onChange={setPeriod} />
      {data && total === 0 && (
        <Text style={[type.body, { color: colors.inkMuted }]}>No spending this {period} yet.</Text>
      )}
      {total > 0 && (
        <View style={stacked ? styles.stacked : styles.body}>
          <Donut size={112} slices={rows.map((r) => ({ key: r.categoryId ?? "other", value: r.amount, color: r.color }))} track={colors.line} />
          <View style={styles.legend}>
            {rows.map((r) => {
              const over = r.budget !== null && r.amount > r.budget;
              const pct = Math.round((r.amount / total) * 100);
              return (
                <Pressable
                  key={r.categoryId ?? "other"}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.name}, ${pct} percent${over ? ", over budget" : ""}`}
                  accessibilityHint="Shows these transactions"
                  onPress={() =>
                    router.navigate({ pathname: "/activity", params: { period, ...(r.categoryId ? { categoryId: r.categoryId } : {}) } })
                  }
                  style={styles.legendRow}
                >
                  <View style={[styles.swatch, { backgroundColor: r.color }]} />
                  <Text numberOfLines={1} style={[type.label, styles.flex, { color: colors.ink }]}>
                    {r.name}
                  </Text>
                  <Text style={[type.label, { color: over ? colors.danger : colors.inkMuted }]}>{over ? "Over" : `${pct}%`}</Text>
                  <Amount value={r.amount} role="label" color={over ? colors.danger : undefined} />
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  stacked: { alignItems: "center", gap: spacing.md },
  legend: { flex: 1, alignSelf: "stretch" },
  legendRow: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  flex: { flex: 1 },
});
