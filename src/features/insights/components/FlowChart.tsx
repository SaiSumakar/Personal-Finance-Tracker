import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { Amount, useMoney } from "@/components/Amount";
import { Dot } from "@/components/controls";
import { useGrow } from "@/components/motion";
import { percent } from "@/domain/insights";
import { radius, spacing, strong, type, useColors } from "@/theme";

export type Flow = { key: string; label: string; income: number; expense: number; onPress: () => void };

const BAR_AREA = 96;

/** One bar, growing up to its height. */
function Bar({ height, color }: { height: number; color: string }) {
  const grow = useGrow(height);
  const tall = useAnimatedStyle(() => ({ height: grow.get() }));
  return <Animated.View style={[styles.bar, { backgroundColor: color }, tall]} />;
}

/**
 * Received (left bar) and spent (right bar) for the last few periods; the last one is the period
 * on screen, and its totals double as the legend. `showKept` is off for one account: transfers move its money too. Tapping an earlier pair goes to that period.
 */
export function FlowChart({ flows, showKept = true }: { flows: Flow[]; showKept?: boolean }) {
  const colors = useColors();
  const money = useMoney();
  const shown = flows[flows.length - 1];
  const max = Math.max(...flows.flatMap((f) => [f.income, f.expense]), 1);
  const kept = showKept && shown.income > 0 ? (shown.income - shown.expense) / shown.income : null;
  const bar = (value: number, color: string) => <Bar height={value > 0 ? Math.max((value / max) * BAR_AREA, 4) : 0} color={color} />;

  return (
    <>
      <View style={styles.totals}>
        {(
          [
            ["Received", shown.income, colors.income],
            ["Spent", shown.expense, colors.ink],
          ] as const
        ).map(([label, value, color]) => (
          <View key={label} style={styles.total}>
            <View style={styles.legend}>
              <Dot color={color} size={10} />
              <Text style={[type.label, { color: colors.inkMuted }]}>{label}</Text>
            </View>
            <Amount value={value} role="title" />
          </View>
        ))}
      </View>

      {/* One period alone has nothing to compare: the totals say it all. */}
      {flows.length > 1 && (
        <View style={styles.pairs}>
          {flows.map((f) => {
            const selected = f === shown;
            return (
              <Pressable
                key={f.key}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${f.label}: received ${money(f.income)}, spent ${money(f.expense)}`}
                accessibilityHint={selected ? undefined : "Shows this period"}
                disabled={selected}
                onPress={f.onPress}
                style={[styles.pair, selected && { backgroundColor: colors.accentSoft }]}
              >
                <View style={[styles.bars, { borderBottomColor: colors.line }]}>
                  {bar(f.income, colors.income)}
                  {bar(f.expense, colors.ink)}
                </View>
                <Text style={[type.label, styles.pairLabel, { color: selected ? colors.ink : colors.inkMuted }, selected && strong]}>{f.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {kept !== null && (
        <Text style={[type.body, { color: kept >= 0 ? colors.income : colors.danger }]}>
          {kept >= 0 ? `You kept ${percent(kept)} of what came in.` : `You spent ${percent(-kept)} more than came in.`}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  totals: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.lg, rowGap: spacing.sm },
  total: { flexGrow: 1, flexBasis: "40%", gap: spacing.xs },
  legend: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  pairs: { flexDirection: "row", gap: spacing.xs },
  pair: { flex: 1, borderRadius: radius.md, paddingVertical: spacing.sm, gap: spacing.xs },
  bars: { height: BAR_AREA, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 3, borderBottomWidth: 1 },
  bar: { width: 12, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  pairLabel: { textAlign: "center" },
});
