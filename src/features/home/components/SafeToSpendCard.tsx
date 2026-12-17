import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Defs, Line, Pattern, Rect } from "react-native-svg";

import { Amount } from "@/components/Amount";
import { Button, Card } from "@/components/controls";
import { formatMoney } from "@/domain/money";
import type { BudgetStatus } from "@/domain/summary";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { radius, type, useColors } from "@/theme";

const METER_HEIGHT = 10;

/** Budget used, as a bar. Over budget it fills red with stripes, so it reads without color. */
function Meter({ status }: { status: BudgetStatus }) {
  const colors = useColors();
  const ratio = Math.min(status.spent / status.budget, 1);
  const fill = status.state === "over" ? colors.danger : status.state === "fast" ? colors.warning : colors.income;
  return (
    <View style={[styles.track, { backgroundColor: colors.line }]}>
      <Svg width={`${ratio * 100}%`} height={METER_HEIGHT}>
        <Defs>
          <Pattern id="hatch" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Line x1={0} y1={0} x2={0} y2={6} stroke={colors.surface} strokeWidth={2} />
          </Pattern>
        </Defs>
        <Rect width="100%" height={METER_HEIGHT} fill={fill} />
        {status.state === "over" && <Rect width="100%" height={METER_HEIGHT} fill="url(#hatch)" />}
      </Svg>
    </View>
  );
}

/** "Am I okay this month?": per-day allowance against the overall budget. */
export function SafeToSpendCard({ status }: { status: BudgetStatus | null }) {
  const colors = useColors();
  const hidden = useSettingsStore((s) => s.settings.hideBalances);

  if (!status) {
    return (
      <Card title="Safe to spend today">
        <Text style={[type.body, { color: colors.inkMuted }]}>
          Set a monthly budget to see how much you can spend each day and whether you are on pace.
        </Text>
        <Button label="Set a budget" variant="outline" onPress={() => router.push("/budgets")} />
      </Card>
    );
  }

  const message =
    status.state === "over"
      ? `Over budget by ${formatMoney(-status.left)}`
      : status.state === "fast"
        ? "Spending faster than usual for this point in the month"
        : "On track";
  const messageColor = status.state === "over" ? colors.danger : status.state === "fast" ? colors.warning : colors.income;

  return (
    <Card title="Safe to spend today">
      <Amount value={status.perDay} role="balance" />
      <Meter status={status} />
      <Text style={[type.label, { color: messageColor }]}>{message}</Text>
      {!hidden && (
        <Text style={[type.label, { color: colors.inkMuted }]}>
          {status.left > 0 ? `${formatMoney(status.left)} of ${formatMoney(status.budget)} left` : `Budget ${formatMoney(status.budget)}`} ·{" "}
          {status.daysLeft === 1 ? "last day" : `${status.daysLeft} days to go`}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  track: { height: METER_HEIGHT, borderRadius: radius.pill, overflow: "hidden" },
});
