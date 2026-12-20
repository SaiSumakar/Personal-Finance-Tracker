import { Pressable, StyleSheet, Text, View } from "react-native";

import { Amount, useMoney } from "@/components/Amount";
import { HatchedFill } from "@/components/HatchedFill";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

import type { CategoryRow } from "../category-rows";

const BAR_HEIGHT = 8;

type Props = {
  bars: (CategoryRow & { before: number })[];
  /** What the changes are measured against, e.g. "this point last month"; null hides them. */
  comparedWith: string | null;
};

/**
 * Spending per category as bars on one scale, with the change from the period before. A tick marks
 * the category's budget; over budget gets stripes and words.
 */
export function CategoryBars({ bars, comparedWith }: Props) {
  const colors = useColors();
  const money = useMoney();
  const max = Math.max(...bars.map((b) => Math.max(b.amount, b.budget ?? 0)), 1);

  return (
    <View>
      {comparedWith && <Text style={[type.label, { color: colors.inkMuted }]}>Changes are against {comparedWith}.</Text>}
      {bars.map((b) => {
        const diff = b.amount - b.before;
        const change = !comparedWith ? "" : diff === 0 ? " · no change" : ` · ${money(Math.abs(diff))} ${diff > 0 ? "more" : "less"}`;
        const budget = b.budget === undefined ? "" : b.over ? "Over budget" : `of ${money(b.budget)} budget`;
        return (
          <Pressable
            key={b.key}
            accessibilityRole="button"
            accessibilityLabel={`${b.name}, ${money(b.amount)}, ${b.pct}%${change}${budget && `, ${budget}`}`}
            accessibilityHint="Shows these transactions"
            onPress={b.onPress}
            style={styles.row}
          >
            <View style={styles.line}>
              <Text numberOfLines={1} style={[type.body, styles.name, { color: colors.ink }]}>
                {b.name}
              </Text>
              <Amount value={b.amount} color={b.over ? colors.danger : undefined} />
            </View>
            <View>
              <View style={[styles.track, { backgroundColor: colors.line }]}>
                <HatchedFill id={`hatch-${b.key}`} ratio={b.amount / max} height={BAR_HEIGHT} color={b.over ? colors.danger : b.color} hatched={b.over} />
              </View>
              {b.budget !== undefined && <View style={[styles.tick, { left: `${(b.budget / max) * 100}%`, backgroundColor: colors.ink }]} />}
            </View>
            <View style={[styles.line, styles.wrap]}>
              <Text style={[type.label, { color: colors.inkMuted }]}>
                {b.pct}%{change}
              </Text>
              {budget !== "" && <Text style={[type.label, { color: b.over ? colors.danger : colors.inkMuted }]}>{budget}</Text>}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: touchTarget, justifyContent: "center", gap: spacing.xs, paddingVertical: spacing.sm },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", columnGap: spacing.sm },
  // Large text: the budget drops to its own line instead of squeezing the change.
  wrap: { flexWrap: "wrap" },
  name: { flex: 1 },
  track: { height: BAR_HEIGHT, borderRadius: radius.pill, overflow: "hidden" },
  tick: { position: "absolute", top: -3, width: 2, height: BAR_HEIGHT + 6, borderRadius: 1, marginLeft: -2 },
});
