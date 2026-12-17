import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import type { Insight } from "@/domain/insights";
import { radius, spacing, type, useColors } from "@/theme";

const TONE_WORD = { good: "Good news", warn: "Heads up", info: "Noticed" } as const;

/** One insight. The tone is a word and a color bar, so it reads without color too. */
export function InsightCard({ insight }: { insight: Insight }) {
  const colors = useColors();
  const tone = insight.tone === "good" ? colors.income : insight.tone === "warn" ? colors.warning : colors.accent;
  const open = insight.categoryId
    ? () => router.navigate({ pathname: "/activity", params: { period: "month", categoryId: insight.categoryId } })
    : undefined;

  return (
    <Pressable
      accessibilityRole={open ? "button" : undefined}
      accessibilityHint={open ? "Shows these transactions" : undefined}
      disabled={!open}
      onPress={open}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}
    >
      <View style={[styles.bar, { backgroundColor: tone }]} />
      <View style={styles.text}>
        <Text style={[type.label, { color: tone }]}>{TONE_WORD[insight.tone]}</Text>
        <Text style={[type.title, { color: colors.ink }]}>{insight.title}</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>{insight.body}</Text>
      </View>
      {open && <Icon name="chevron" color={colors.inkMuted} size={18} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingRight: spacing.lg,
    overflow: "hidden",
  },
  bar: { width: 4, alignSelf: "stretch" },
  text: { flex: 1, padding: spacing.lg, gap: 2 },
});
