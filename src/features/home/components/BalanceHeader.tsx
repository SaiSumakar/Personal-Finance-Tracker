import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Ellipse, G } from "react-native-svg";

import type { AccountWithBalance } from "@/application/account.service";
import { Amount } from "@/components/Amount";
import { Dot } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { formatMoney } from "@/domain/money";
import { isBelowZero } from "@/domain/top-up";
import { notifyError } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { dark } from "@/theme/colors";
import { card, paletteColor, radius, spacing, strong, touchTarget, type, useColors } from "@/theme";

type Props = { accounts: AccountWithBalance[]; spent: number; previous: number };

/** The one decorative element in Trace: a faint security-print guilloche behind the balance. */
function Guilloche({ color }: { color: string }) {
  return (
    <Svg width={260} height={260} viewBox="0 0 260 260" style={styles.guilloche} pointerEvents="none">
      <G fill="none" stroke={color} strokeWidth={0.6}>
        <Circle cx="130" cy="130" r="120" />
        <Circle cx="130" cy="130" r="104" />
        <Circle cx="130" cy="130" r="88" />
        <Ellipse cx="130" cy="130" rx="120" ry="60" />
        <Ellipse cx="130" cy="130" rx="60" ry="120" />
        <Ellipse cx="130" cy="130" rx="110" ry="80" transform="rotate(45 130 130)" />
        <Ellipse cx="130" cy="130" rx="110" ry="80" transform="rotate(-45 130 130)" />
        <Ellipse cx="130" cy="130" rx="110" ry="50" transform="rotate(22.5 130 130)" />
        <Ellipse cx="130" cy="130" rx="110" ry="50" transform="rotate(-22.5 130 130)" />
      </G>
    </Svg>
  );
}

export function BalanceHeader({ accounts, spent, previous }: Props) {
  const colors = useColors();
  const hidden = useSettingsStore((s) => s.settings.hideBalances);
  const toggle = useSettingsStore((s) => s.toggleHideBalances);
  const total = accounts.reduce((sum, a) => sum + a.balance, 0);
  // Against the same point in the previous cycle.
  const diff = spent - previous;

  return (
    <View style={[styles.header, { backgroundColor: colors.header }]}>
      <Guilloche color={colors.onHeader} />
      <View style={styles.row}>
        <View style={styles.label}>
          <Text style={[type.label, { color: colors.onHeader }]}>Total balance</Text>
        </View>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: hidden }}
          accessibilityLabel="Hide balances"
          onPress={() => toggle().catch(notifyError)}
          style={styles.eye}
        >
          <Icon name={hidden ? "hide" : "show"} color={colors.onHeader} size={20} />
        </Pressable>
      </View>
      <Amount value={total} role="balance" color={colors.onHeader} />
      <View style={styles.paceRow}>
        <Text style={[type.label, styles.soft, { color: colors.onHeader }]}>
          Spent <Amount value={spent} role="label" color={colors.onHeader} /> this month
        </Text>
        {!hidden && diff !== 0 && previous > 0 && (
          <View
            accessible
            accessibilityLabel={`${formatMoney(Math.abs(diff))} ${diff < 0 ? "less" : "more"} than by this point last month`}
            style={[styles.pace, { backgroundColor: colors.headerRaised }]}
          >
            <Icon name={diff < 0 ? "down" : "up"} color={colors.onHeader} size={14} />
            <Text style={[type.label, { color: colors.onHeader }]}>
              {formatMoney(Math.abs(diff))} {diff < 0 ? "less" : "more"} than by now last month
            </Text>
          </View>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {accounts.map((a) => (
          <Pressable
            key={a.id}
            accessibilityRole="button"
            accessibilityHint="Opens the account"
            onPress={() => router.push(`/accounts/${a.id}`)}
            style={[styles.chip, { backgroundColor: colors.headerRaised }]}
          >
            <View style={styles.chipName}>
              <Dot color={paletteColor(dark, a.colorIndex)} size={8} />
              <Text numberOfLines={1} style={[type.label, styles.soft, styles.flex, { color: colors.onHeader }]}>
                {a.name}
              </Text>
            </View>
            <Amount value={a.balance} role="body" color={colors.onHeader} style={strong} />
            {isBelowZero(a) && (
              <View style={styles.chipName}>
                <Icon name="warning" color={colors.onHeader} size={14} />
                <Text style={[type.label, { color: colors.onHeader }]}>Check this</Text>
              </View>
            )}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { ...card, gap: spacing.sm, overflow: "hidden" },
  guilloche: { position: "absolute", right: -60, top: -40, opacity: 0.16 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  eye: { width: touchTarget, height: touchTarget, alignItems: "flex-end", justifyContent: "center", marginVertical: -spacing.md },
  soft: { opacity: 0.85 },
  paceRow: { gap: spacing.sm, alignItems: "flex-start" },
  pace: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  chips: { gap: spacing.sm, paddingTop: spacing.md },
  chip: { borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, minWidth: 112, maxWidth: 190, gap: 2 },
  chipName: { flexDirection: "row", alignItems: "center", gap: 6 },
  flex: { flexShrink: 1 },
});
