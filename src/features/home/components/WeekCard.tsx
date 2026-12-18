import { format } from "date-fns";
import { StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Card } from "@/components/controls";
import { addDays, fromLocalDay, type LocalDay } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { radius, spacing, type, useColors } from "@/theme";

const BAR_HEIGHT = 72;

/** This week (Monday to Sunday) as seven bars; today stands out, days still ahead stay empty. */
export function WeekCard({ start, today, byDay }: { start: LocalDay; today: LocalDay; byDay: Map<LocalDay, number> }) {
  const colors = useColors();
  const hidden = useSettingsStore((s) => s.settings.hideBalances);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const values = days.map((d) => byDay.get(d) ?? 0);
  const max = Math.max(...values, 1);
  const total = values.reduce((t, v) => t + v, 0);
  const passed = days.filter((d) => d <= today).length;
  const summary = days
    .filter((d) => d <= today)
    .map((d, i) => `${format(fromLocalDay(d), "EEEE")} ${formatMoney(values[i])}`)
    .join(", ");

  return (
    <Card>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
          This week
        </Text>
        <Amount value={total} role="title" />
      </View>
      <View
        style={styles.bars}
        accessible
        accessibilityLabel={hidden ? "Spending by day this week, amounts hidden" : `Spending by day this week: ${summary}`}
      >
        {days.map((d, i) => {
          const isToday = d === today;
          const ahead = d > today;
          // At least a full round cap, so a small day still reads as a bar.
          const h = values[i] > 0 ? Math.max((values[i] / max) * BAR_HEIGHT, 20) : 0;
          return (
            <View key={d} style={styles.col}>
              <View style={[styles.slot, { backgroundColor: ahead ? "transparent" : colors.track, borderColor: colors.line }, ahead && styles.ahead]}>
                {h > 0 && <View style={[styles.bar, { height: h, backgroundColor: isToday ? colors.accent : colors.ink, opacity: isToday ? 1 : 0.55 }]} />}
              </View>
              <Text style={[type.label, { color: isToday ? colors.accent : colors.inkMuted }, isToday && styles.strong]}>
                {format(fromLocalDay(d), "EEEEE")}
              </Text>
            </View>
          );
        })}
      </View>
      <Text style={[type.label, { color: colors.inkMuted }]}>
        {total === 0 ? (
          "Nothing spent yet this week."
        ) : (
          <>
            About <Amount value={Math.round(total / passed / 100) * 100} role="label" color={colors.inkMuted} /> a day so far
          </>
        )}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  bars: { flexDirection: "row", gap: spacing.sm },
  col: { flex: 1, alignItems: "center", gap: spacing.xs },
  slot: { width: 20, height: BAR_HEIGHT, borderRadius: radius.pill, justifyContent: "flex-end", overflow: "hidden" },
  ahead: { borderWidth: 1, borderStyle: "dashed" },
  bar: { width: "100%", borderRadius: radius.pill },
  strong: { fontWeight: "700" },
});
