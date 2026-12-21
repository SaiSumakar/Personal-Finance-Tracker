import { router, Stack } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { useMoney } from "@/components/Amount";
import { Button } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { container } from "@/di/container";
import { today as todayOf } from "@/domain/dates";
import { budgetStatus, pace, paceWindow } from "@/domain/summary";
import { SafeToSpendCard } from "@/features/home/components/SafeToSpendCard";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { radius, spacing, type, useColors } from "@/theme";

import { FooterScreen } from "./FooterScreen";

export type CaughtUpSummary = { count: number; total: number; unrecorded: number };

/** The end of catching up: what was added, and what it means for today. */
export function CaughtUp({ summary }: { summary: CaughtUpSummary }) {
  const colors = useColors();
  const money = useMoney();
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const { data } = useLedgerQuery(async () => {
    const { transactionService, budgetService, repeatingService } = container();
    const today = todayOf();
    const [window, budgets, bills] = await Promise.all([
      transactionService.list({ range: paceWindow(today, startDay), types: ["expense"] }),
      budgetService.byCategory(),
      repeatingService.billsDue(today, startDay),
    ]);
    const overall = budgets.get(null);
    return { status: overall ? budgetStatus(overall, pace(window, today, startDay), today, startDay, bills.reduce((sum, b) => sum + b.amount, 0)) : null };
  }, `caught-up:${startDay}`);

  const { count, total, unrecorded } = summary;
  return (
    <FooterScreen footer={<Button label="Done" onPress={router.back} />}>
      <Stack.Screen options={{ title: "Catch up" }} />
      <View style={styles.head}>
        {/* Green at 14%, as insight badges do. */}
        <View style={[styles.badge, { backgroundColor: `${colors.income}24` }]}>
          <Icon name="check" color={colors.income} size={20} />
        </View>
        <View style={styles.text}>
          <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
            You&apos;re up to date
          </Text>
          <Text style={[type.body, { color: colors.inkMuted }]}>
            {count > 0 ? `${count} added, ${money(total)} in all.` : "No purchases added for those days."}
            {unrecorded > 0 && ` ${money(unrecorded)} is unrecorded: if you remember what it was, tap it in Activity.`}
          </Text>
        </View>
      </View>
      {data && <SafeToSpendCard status={data.status} />}
    </FooterScreen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", gap: spacing.md, marginHorizontal: spacing.lg, marginBottom: spacing.xl },
  badge: { width: 36, height: 36, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: spacing.xs },
});
