import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Defs, Line, Pattern, Rect } from "react-native-svg";

import { Amount } from "@/components/Amount";
import { touchTarget, type, useColors, radius, spacing } from "@/theme";

export type Bar = { key: string; name: string; color: string; amount: number; budget: number | null; onPress?: () => void };

const BAR_HEIGHT = 8;

/** Spending per category as bars scaled to the largest; over budget gets stripes and words. */
export function CategoryBars({ bars }: { bars: Bar[] }) {
  const colors = useColors();
  const max = Math.max(...bars.map((b) => b.amount), 1);
  const total = bars.reduce((t, b) => t + b.amount, 0);

  return (
    <View>
      {bars.map((b) => {
        const over = b.budget !== null && b.amount > b.budget;
        const pct = total ? Math.round((b.amount / total) * 100) : 0;
        return (
          <Pressable
            key={b.key}
            accessibilityRole={b.onPress ? "button" : undefined}
            accessibilityLabel={`${b.name}, ${pct} percent${over ? ", over budget" : ""}`}
            disabled={!b.onPress}
            onPress={b.onPress}
            style={styles.row}
          >
            <View style={styles.head}>
              <Text numberOfLines={1} style={[type.label, styles.name, { color: colors.ink }]}>
                {b.name}
              </Text>
              <Text style={[type.label, { color: over ? colors.danger : colors.inkMuted }]}>{over ? "Over budget" : `${pct}%`}</Text>
              <Amount value={b.amount} role="label" color={over ? colors.danger : undefined} />
            </View>
            <View style={[styles.track, { backgroundColor: colors.line }]}>
              <Svg width={`${(b.amount / max) * 100}%`} height={BAR_HEIGHT}>
                <Defs>
                  <Pattern id={`hatch-${b.key}`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <Line x1={0} y1={0} x2={0} y2={6} stroke={colors.surface} strokeWidth={2} />
                  </Pattern>
                </Defs>
                <Rect width="100%" height={BAR_HEIGHT} fill={over ? colors.danger : b.color} />
                {over && <Rect width="100%" height={BAR_HEIGHT} fill={`url(#hatch-${b.key})`} />}
              </Svg>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: touchTarget, justifyContent: "center", gap: spacing.xs, paddingVertical: spacing.xs },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { flex: 1 },
  track: { height: BAR_HEIGHT, borderRadius: radius.pill, overflow: "hidden" },
});
