import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Amount, useMoney } from "@/components/Amount";
import { Button, Card, IconButton } from "@/components/controls";
import { HatchedFill } from "@/components/HatchedFill";
import { Icon, type IconName } from "@/components/Icon";
import type { BudgetStatus } from "@/domain/summary";
import { notifyError } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { radius, spacing, type, useColors } from "@/theme";

const METER_HEIGHT = 12;

/**
 * Budget used, as a bar, with a tick where an even pace would be today: fill past the tick means
 * spending ahead of the month. Over budget it fills red with stripes, so it reads without color.
 */
function Meter({ status }: { status: BudgetStatus }) {
  const colors = useColors();
  const ratio = Math.min(status.spent / status.budget, 1);
  const fill = status.state === "over" ? colors.danger : status.state === "ok" ? colors.income : colors.warning;
  return (
    <View>
      <View style={[styles.track, { backgroundColor: colors.track }]}>
        <HatchedFill id="meter-hatch" ratio={ratio} height={METER_HEIGHT} color={fill} hatched={status.state === "over"} rounded />
      </View>
      {status.state !== "over" && (
        <View style={[styles.tick, { left: `${status.paceShare * 100}%`, backgroundColor: colors.ink }]} />
      )}
    </View>
  );
}

const STATE: Record<BudgetStatus["state"], { icon: IconName; text: (s: BudgetStatus, money: (value: number) => string) => string }> = {
  // Today's even share can run out on a day the month is still on pace: say both, so "₹0 left today" doesn't read as a contradiction.
  ok: { icon: "check", text: (s) => (s.spentToday > 0 && s.safeToday < 100 ? "Today's share is used up · month still on track" : "On track for the month") },
  fast: { icon: "warning", text: () => "Ahead of an even pace for the month" },
  bills: { icon: "warning", text: () => "Bills still due are more than what's left" },
  over: { icon: "warning", text: (s, money) => `Over budget by ${money(-s.left)}` },
};

/** "Am I okay this month?": what can be spent per day for the rest of the cycle, and the pace so far. */
export function SafeToSpendCard({ status }: { status: BudgetStatus | null }) {
  const colors = useColors();
  const money = useMoney();
  const tipDismissed = useSettingsStore((s) => s.settings.budgetTipDismissed);
  const update = useSettingsStore((s) => s.update);

  if (!status) {
    if (tipDismissed) return null;
    return (
      <Card>
        <View style={styles.tipHead}>
          <Text style={[type.label, styles.flex, { color: colors.inkMuted }]}>Safe to spend today</Text>
          <View style={styles.close}>
            <IconButton icon="close" label="Don't suggest a budget" onPress={() => void update({ budgetTipDismissed: true }).catch(notifyError)} />
          </View>
        </View>
        <Text style={[type.body, { color: colors.ink }]}>
          Set a monthly budget to see how much you can spend each day and whether you are on pace.
        </Text>
        <Button label="Set a budget" variant="tonal" onPress={() => router.push("/budgets")} />
      </Card>
    );
  }

  const tone = status.state === "over" ? colors.danger : status.state === "ok" ? colors.income : colors.warning;
  const { icon, text } = STATE[status.state];
  // Whole rupees: a day's allowance doesn't need paise.
  const safe = Math.floor(status.safeToday / 100) * 100;

  return (
    <Card>
      <View style={styles.headRow}>
        <Text style={[type.label, { color: colors.inkMuted }]}>Safe to spend today</Text>
        <Text style={[type.label, { color: colors.inkMuted }]}>
          {status.daysLeft === 1 ? "Last day" : `${status.daysLeft} days left`}
        </Text>
      </View>
      <View style={styles.hero}>
        <Amount value={safe} role="balance" />
        <Text style={[type.body, { color: colors.inkMuted }]}>{status.spentToday > 0 ? "left today" : "a day"}</Text>
      </View>
      {status.billsDue > 0 && (
        <Text style={[type.label, { color: colors.inkMuted }]}>
          After <Amount value={status.billsDue} role="label" color={colors.inkMuted} /> of bills still due
        </Text>
      )}
      {status.lateBefore > 0 && (
        <Text style={[type.label, { color: colors.warning }]}>
          <Amount value={status.lateBefore} role="label" color={colors.warning} /> late from earlier months, not in this month&apos;s budget
        </Text>
      )}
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
        <Text style={[type.label, styles.flex, { color: tone }]}>{text(status, money)}</Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  tipHead: { flexDirection: "row", alignItems: "center" },
  // The button's 48dp target shouldn't make the title row taller than other cards'.
  close: { marginVertical: -spacing.md, marginRight: -spacing.md },
  hero: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm, marginTop: -spacing.xs },
  track: { height: METER_HEIGHT, borderRadius: radius.pill, overflow: "hidden" },
  tick: { position: "absolute", top: -4, width: 2, height: METER_HEIGHT + 8, borderRadius: 1, marginLeft: -1 },
  state: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  flex: { flex: 1 },
});
