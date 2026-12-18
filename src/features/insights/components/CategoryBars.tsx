import { Pressable, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { HatchedFill } from "@/components/HatchedFill";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

import type { CategoryRow } from "../category-rows";

const BAR_HEIGHT = 8;

/** Spending per category as bars scaled to the largest; over budget gets stripes and words. */
export function CategoryBars({ bars }: { bars: CategoryRow[] }) {
  const colors = useColors();
  const max = Math.max(...bars.map((b) => b.amount), 1);

  return (
    <View>
      {bars.map((b) => (
        <Pressable
          key={b.key}
          accessibilityRole="button"
          accessibilityLabel={`${b.name}, ${b.pct} percent${b.over ? ", over budget" : ""}`}
          accessibilityHint="Shows these transactions"
          onPress={b.onPress}
          style={styles.row}
        >
          <View style={styles.head}>
            <Text numberOfLines={1} style={[type.label, styles.name, { color: colors.ink }]}>
              {b.name}
            </Text>
            <Text style={[type.label, { color: b.over ? colors.danger : colors.inkMuted }]}>{b.over ? "Over budget" : `${b.pct}%`}</Text>
            <Amount value={b.amount} role="label" color={b.over ? colors.danger : undefined} />
          </View>
          <View style={[styles.track, { backgroundColor: colors.line }]}>
            <HatchedFill id={`hatch-${b.key}`} ratio={b.amount / max} height={BAR_HEIGHT} color={b.over ? colors.danger : b.color} hatched={b.over} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: touchTarget, justifyContent: "center", gap: spacing.xs, paddingVertical: spacing.xs },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { flex: 1 },
  track: { height: BAR_HEIGHT, borderRadius: radius.pill, overflow: "hidden" },
});
