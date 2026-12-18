import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "@/components/Icon";
import type { Insight } from "@/domain/insights";
import { openActivity } from "@/features/activity/open-activity";
import { card, radius, spacing, strong, type, useColors } from "@/theme";

const TONE: Record<Insight["tone"], { word: string; icon: IconName }> = {
  good: { word: "Good news", icon: "check" },
  warn: { word: "Heads up", icon: "warning" },
  info: { word: "Noticed", icon: "insights" },
};

/** One insight. The tone is a word and an icon in a tinted chip, so it reads without color too. */
export function InsightCard({ insight }: { insight: Insight }) {
  const colors = useColors();
  const tone = insight.tone === "good" ? colors.income : insight.tone === "warn" ? colors.warning : colors.accent;
  const { word, icon } = TONE[insight.tone];
  const { categoryId } = insight;
  const open = categoryId ? () => openActivity("month", categoryId) : undefined;

  return (
    <Pressable
      accessibilityRole={open ? "button" : undefined}
      accessibilityHint={open ? "Shows these transactions" : undefined}
      disabled={!open}
      onPress={open}
      android_ripple={open ? { color: colors.track, foreground: true } : undefined}
      style={[styles.card, { backgroundColor: colors.surface }]}
    >
      <View style={styles.head}>
        {/* Tone color at 14% for the chip bed; the label itself keeps full contrast. */}
        <View style={[styles.chip, { backgroundColor: `${tone}24` }]}>
          <Icon name={icon} color={tone} size={14} />
          <Text style={[type.label, strong, { color: tone }]}>{word}</Text>
        </View>
        {open && <Icon name="chevron" color={colors.inkMuted} size={18} />}
      </View>
      <Text style={[type.title, { color: colors.ink }]}>{insight.title}</Text>
      <Text style={[type.body, { color: colors.inkMuted }]}>{insight.body}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { ...card, gap: spacing.xs, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.xs },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 4 },
});
