import { Pressable, StyleSheet, Text, View } from "react-native";

import { HIDDEN_AMOUNT } from "@/components/Amount";
import { Icon, type IconName } from "@/components/Icon";
import type { Insight } from "@/domain/insights";
import { openActivity } from "@/features/activity/open-activity";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { card, radius, spacing, strong, type, useColors } from "@/theme";

const TONE: Record<Insight["tone"], { word: string; icon: IconName }> = {
  good: { word: "Good news", icon: "check" },
  warn: { word: "Heads up", icon: "warning" },
  info: { word: "Noticed", icon: "insights" },
};

/** Amounts inside an insight's sentence. */
const AMOUNT = /₹\d(?:[\d,]*\d)?(?:\.\d\d)?/g;

/**
 * One insight: a card of its own (Home), or a `compact` row inside a card (Insights). The tone is
 * a word and an icon in a tint, so it reads without color too.
 */
export function InsightCard({ insight, compact = false }: { insight: Insight; compact?: boolean }) {
  const colors = useColors();
  const hidden = useSettingsStore((s) => s.settings.hideBalances);
  const tone = insight.tone === "good" ? colors.income : insight.tone === "warn" ? colors.warning : colors.accent;
  const { word, icon } = TONE[insight.tone];
  const { categoryId } = insight;
  const open = categoryId ? () => openActivity({ period: "month", categoryId }) : undefined;

  const bed = { backgroundColor: `${tone}24` }; // Tone color at 14%; the label itself keeps full contrast.
  const chevron = open && <Icon name="chevron" color={colors.inkMuted} size={18} />;
  const text = (
    <>
      <Text style={[compact ? [type.body, strong] : type.title, { color: colors.ink }]}>{insight.title}</Text>
      <Text style={[compact ? type.label : type.body, { color: colors.inkMuted }]}>
        {hidden ? insight.body.replace(AMOUNT, HIDDEN_AMOUNT) : insight.body}
      </Text>
    </>
  );

  return (
    <Pressable
      accessibilityRole={open ? "button" : undefined}
      accessibilityHint={open ? "Shows these transactions" : undefined}
      disabled={!open}
      onPress={open}
      android_ripple={open ? { color: colors.track, foreground: true } : undefined}
      style={compact ? styles.row : [styles.card, { backgroundColor: colors.surface }]}
    >
      {compact ? (
        <>
          <View style={[styles.badge, bed]}>
            <Icon name={icon} color={tone} size={18} />
          </View>
          <View style={styles.rowText}>
            <Text style={[type.label, strong, { color: tone }]}>{word}</Text>
            {text}
          </View>
          {chevron}
        </>
      ) : (
        <>
          <View style={styles.head}>
            <View style={[styles.chip, bed]}>
              <Icon name={icon} color={tone} size={14} />
              <Text style={[type.label, strong, { color: tone }]}>{word}</Text>
            </View>
            {chevron}
          </View>
          {text}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { ...card, gap: spacing.sm, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.xs },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowText: { flex: 1 },
  badge: { width: 36, height: 36, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
});
