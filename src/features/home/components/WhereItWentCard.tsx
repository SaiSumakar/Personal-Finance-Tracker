import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Card, Dot, Segmented } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { Bone, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { periodRange, today, type Period } from "@/domain/dates";
import { spendingByCategory, topSlices } from "@/domain/summary";
import { toCategoryRows } from "@/features/insights/category-rows";
import { useFreshData, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs } from "@/features/ledger/use-refs";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { PERIOD_OPTIONS } from "@/features/shared/options";
import { radius, spacing, type, useColors } from "@/theme";

const BAR_HEIGHT = 12;
const ROWS = 6;

/** Spending by category for the period: one stacked bar, then the categories ranked (tap opens Activity). */
export function WhereItWentCard() {
  const colors = useColors();
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const [period, setPeriod] = useState<Period>("month");
  const refs = useRefs().data;

  const query = useLedgerQuery(async () => {
    const txs = await container().transactionService.list({ range: periodRange(period, today(), startDay), types: ["expense"] });
    return spendingByCategory(txs);
  }, `where:${period}:${startDay}`);
  // Undefined while another period loads: the skeleton shows instead of the old numbers.
  const slices = useFreshData(query);
  const rows = slices && refs ? toCategoryRows(topSlices(slices, ROWS, period === "month" ? refs.budgets : undefined), { period }, refs, colors) : undefined;
  const total = rows?.reduce((t, r) => t + r.amount, 0) ?? 0;

  return (
    <Card>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
          Where it went
        </Text>
        {total > 0 && <Amount value={total} role="title" />}
      </View>
      <Segmented options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />

      {!rows && query.error && <EmptyState title="Couldn't load your spending" body={query.error} />}
      {!rows && !query.error && (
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
      {rows && total === 0 && <Text style={[type.body, { color: colors.inkMuted }]}>No spending this {period} yet.</Text>}
      {rows && total > 0 && (
        <View style={styles.body}>
          <View style={styles.stack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {rows.map((r) => (
              <View key={r.key} style={{ flex: r.amount, backgroundColor: r.color }} />
            ))}
          </View>
          <View>
            {rows.map((r) => (
              <Pressable
                key={r.key}
                accessibilityRole="button"
                accessibilityLabel={`${r.name}, ${r.pct} percent${r.over ? ", over budget" : ""}`}
                accessibilityHint="Shows these transactions"
                android_ripple={{ color: colors.track }}
                onPress={r.onPress}
                style={styles.row}
              >
                <Dot color={r.color} size={10} />
                <Text numberOfLines={1} style={[type.body, styles.flex, { color: colors.ink }]}>
                  {r.name}
                </Text>
                <Text style={[type.label, styles.pct, { color: r.over ? colors.danger : colors.inkMuted }]}>
                  {r.over ? "Over" : `${r.pct}%`}
                </Text>
                <Amount value={r.amount} color={r.over ? colors.danger : undefined} style={styles.amount} />
              </Pressable>
            ))}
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
  pct: { minWidth: 40, textAlign: "right" },
  amount: { minWidth: 84, textAlign: "right" },
  flex: { flex: 1 },
});
