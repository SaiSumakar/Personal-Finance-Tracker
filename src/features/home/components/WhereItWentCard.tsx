import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Card, Segmented } from "@/components/controls";
import { Bone, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { periodRange, today, type Period } from "@/domain/dates";
import { spendingByCategory, topSlices } from "@/domain/summary";
import { useFreshData, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { paletteColor, radius, spacing, type, useColors } from "@/theme";

const PERIODS = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
] as const;

const BAR_HEIGHT = 12;
const ROWS = 6;

/** Spending by category for the period: one stacked bar, then the categories ranked (tap opens Activity). */
export function WhereItWentCard() {
  const colors = useColors();
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const [period, setPeriod] = useState<Period>("month");

  const query = useLedgerQuery(async () => {
    const { transactionService, categoryService, budgetService } = container();
    const [txs, categories, budgets] = await Promise.all([
      transactionService.list({ range: periodRange(period, today(), startDay), types: ["expense"] }),
      categoryService.list({ kind: "expense", includeArchived: true }),
      budgetService.list(),
    ]);
    return {
      slices: topSlices(spendingByCategory(txs), ROWS),
      categories: new Map(categories.map((c) => [c.id, c])),
      budgets: new Map(budgets.map((b) => [b.categoryId, b.amount])),
    };
  }, `where:${period}:${startDay}`);
  // Undefined while another period loads: the skeleton shows instead of the old numbers.
  const data = useFreshData(query);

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
    <Card>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
          Where it went
        </Text>
        {data && total > 0 && <Amount value={total} role="title" />}
      </View>
      <Segmented options={PERIODS} value={period} onChange={setPeriod} />

      {!data && (
        <Skeleton label="Loading spending" immediate>
          <View style={styles.body}>
            <Bone height={BAR_HEIGHT} round />
            {[0.55, 0.45, 0.6, 0.4, 0.5].map((w, i) => (
              <View key={i} style={styles.boneRow}>
                <Bone width={10} height={10} round />
                <Bone width={`${w * 100}%`} />
                <View style={styles.flex} />
                <Bone width={56} />
              </View>
            ))}
          </View>
        </Skeleton>
      )}
      {data && total === 0 && <Text style={[type.body, { color: colors.inkMuted }]}>No spending this {period} yet.</Text>}
      {data && total > 0 && (
        <View style={styles.body}>
          <View style={styles.stack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {rows.map((r) => (
              <View key={r.categoryId ?? "other"} style={{ flex: r.amount, backgroundColor: r.color }} />
            ))}
          </View>
          <View>
            {rows.map((r) => {
              const over = r.budget !== null && r.amount > r.budget;
              const pct = Math.round((r.amount / total) * 100);
              return (
                <Pressable
                  key={r.categoryId ?? "other"}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.name}, ${pct} percent${over ? ", over budget" : ""}`}
                  accessibilityHint="Shows these transactions"
                  android_ripple={{ color: colors.track }}
                  onPress={() =>
                    router.navigate({ pathname: "/activity", params: { period, ...(r.categoryId ? { categoryId: r.categoryId } : {}) } })
                  }
                  style={styles.row}
                >
                  <View style={[styles.swatch, { backgroundColor: r.color }]} />
                  <Text numberOfLines={1} style={[type.body, styles.flex, { color: colors.ink }]}>
                    {r.name}
                  </Text>
                  <Text style={[type.label, styles.pct, { color: over ? colors.danger : colors.inkMuted }]}>
                    {over ? "Over" : `${pct}%`}
                  </Text>
                  <Amount value={r.amount} color={over ? colors.danger : undefined} style={styles.amount} />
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
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  body: { gap: spacing.md },
  // 2dp gaps between segments; the card shows through them.
  stack: { flexDirection: "row", height: BAR_HEIGHT, borderRadius: radius.pill, overflow: "hidden", gap: 2 },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: spacing.md },
  boneRow: { minHeight: 44 - spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.md },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  pct: { minWidth: 40, textAlign: "right" },
  amount: { minWidth: 84, textAlign: "right" },
  flex: { flex: 1 },
});
