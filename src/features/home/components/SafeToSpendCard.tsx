import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Defs, Line, Pattern, Rect } from "react-native-svg";

import { Amount } from "@/components/Amount";
import { Button, Card } from "@/components/controls";
import { Icon, type IconName } from "@/components/Icon";
import { formatMoney } from "@/domain/money";
import type { BudgetStatus } from "@/domain/summary";
import { radius, spacing, type, useColors } from "@/theme";

const METER_HEIGHT = 12;

/**
 * Budget used, as a bar, with a tick where an even pace would be today: fill past the tick means
 * spending ahead of the month. Over budget it fills red with stripes, so it reads without color.
 */
function Meter({ status }: { status: BudgetStatus }) {
  const colors = useColors();
  const ratio = Math.min(status.spent / status.budget, 1);
  const fill = status.state === "over" ? colors.danger : status.state === "fast" ? colors.warning : colors.income;
  return (
    <View>
      <View style={[styles.track, { backgroundColor: colors.track }]}>
        <Svg width={`${ratio * 100}%`} height={METER_HEIGHT}>
          <Defs>
            <Pattern id="hatch" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <Line x1={0} y1={0} x2={0} y2={6} stroke={colors.surface} strokeWidth={2} />
            </Pattern>
          </Defs>
          <Rect width="100%" height={METER_HEIGHT} rx={METER_HEIGHT / 2} fill={fill} />
          {status.state === "over" && <Rect width="100%" height={METER_HEIGHT} fill="url(#hatch)" />}
        </Svg>
      </View>
      {status.state !== "over" && (
        <View style={[styles.tick, { left: `${status.paceShare * 100}%`, backgroundColor: colors.ink }]} />
      )}
    </View>
  );
}

const STATE: Record<BudgetStatus["state"], { icon: IconName; text: (s: BudgetStatus) => string }> = {
  ok: { icon: "check", text: () => "On track for the month" },
  fast: { icon: "warning", text: () => "Ahead of an even pace for the month" },
  over: { icon: "warning", text: (s) => `Over budget by ${formatMoney(-s.left)}` },
};

/** "Am I okay this month?": what can be spent per day for the rest of the cycle, and the pace so far. */
export function SafeToSpendCard({ status }: { status: BudgetStatus | null }) {
  const colors = useColors();

  if (!status) {
    return (
      <Card>
        <Text style={[type.label, { color: colors.inkMuted }]}>Safe to spend today</Text>
        <Text style={[type.body, { color: colors.ink }]}>
          Set a monthly budget to see how much you can spend each day and whether you are on pace.
        </Text>
        <Button label="Set a budget" variant="tonal" onPress={() => router.push("/budgets")} />
      </Card>
    );
  }

  const tone = status.state === "over" ? colors.danger : status.state === "fast" ? colors.warning : colors.income;
  const { icon, text } = STATE[status.state];
  // Whole rupees: a per-day allowance doesn't need paise.
  const perDay = Math.floor(status.perDay / 100) * 100;

  return (
    <Card>
      <View style={styles.headRow}>
        <Text style={[type.label, { color: colors.inkMuted }]}>Safe to spend today</Text>
        <Text style={[type.label, { color: colors.inkMuted }]}>
          {status.daysLeft === 1 ? "Last day" : `${status.daysLeft} days left`}
        </Text>
      </View>
      <View style={styles.hero}>
        <Amount value={perDay} role="balance" />
        <Text style={[type.body, { color: colors.inkMuted }]}>a day</Text>
      </View>
      <Meter status={status} />
      <View style={styles.headRow}>
        <Text style={[type.label, { color: colors.inkMuted }]}>
          <Amount value={Math.abs(status.left)} role="label" color={status.left < 0 ? colors.danger : colors.ink} />
          {status.left < 0 ? " over" : " left"}
        </Text>
        <Text style={[type.label, { color: colors.inkMuted }]}>
          of <Amount value={status.budget} role="label" color={colors.inkMuted} />
        </Text>
      </View>
      <View style={styles.state}>
        <Icon name={icon} color={tone} size={16} />
        <Text style={[type.label, styles.flex, { color: tone }]}>{text(status)}</Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  hero: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm, marginTop: -spacing.xs },
  track: { height: METER_HEIGHT, borderRadius: radius.pill, overflow: "hidden" },
  tick: { position: "absolute", top: -4, width: 2, height: METER_HEIGHT + 8, borderRadius: 1, marginLeft: -1 },
  state: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  flex: { flex: 1 },
});
