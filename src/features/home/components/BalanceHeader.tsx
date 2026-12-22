import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Ellipse, G } from "react-native-svg";

import type { AccountWithBalance } from "@/application/account.service";
import { Amount, useMoney } from "@/components/Amount";
import { Icon } from "@/components/Icon";
import { isBelowZero, splitOwed } from "@/domain/top-up";
import { notifyError } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { dark } from "@/theme/colors";
import { card, spacing, strong, touchTarget, type, useColors } from "@/theme";

import { AccountsSheet } from "./AccountsSheet";

type Props = { accounts: AccountWithBalance[]; spent: number };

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

/** How much you have. Its foot splits the total into have and owe and opens every account as a list, so the card never grows. */
export function BalanceHeader({ accounts, spent }: Props) {
  const colors = useColors();
  const hidden = useSettingsStore((s) => s.settings.hideBalances);
  const toggle = useSettingsStore((s) => s.toggleHideBalances);
  const total = accounts.reduce((sum, a) => sum + a.balance, 0);
  const count = `${accounts.length} ${accounts.length === 1 ? "account" : "accounts"}`;
  const names = accounts.map((a) => a.name).join(", ");
  const { have, owe, owing } = splitOwed(accounts);
  const owes = owing.length > 0;
  // A balance check only covers accounts still in use.
  const toCheck = accounts.filter((a) => !a.archivedAt && isBelowZero(a)).length;
  const check = toCheck > 0 && (toCheck === 1 ? "1 account needs a check" : `${toCheck} accounts need a check`);
  const money = useMoney();
  const [showAccounts, setShowAccounts] = useState(false);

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
      <Text style={[type.label, styles.soft, { color: colors.onHeader }]}>
        Spent <Amount value={spent} role="label" color={colors.onHeader} /> this month
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[owes ? `You have ${money(have)}, you owe ${money(owe)}` : `${count}: ${names}`, check].filter(Boolean).join(". ")}
        accessibilityHint="Shows the balance of each account"
        onPress={() => setShowAccounts(true)}
        style={({ pressed }) => [styles.accounts, { borderTopColor: colors.headerRaised }, pressed && { backgroundColor: colors.headerRaised }]}
      >
        <View style={styles.split}>
          {owes ? (
            <>
              <View style={styles.part}>
                <Text style={[type.label, styles.soft, { color: colors.onHeader }]}>You have</Text>
                <Amount value={have} color={colors.onHeader} style={strong} />
              </View>
              <View style={[styles.divider, { backgroundColor: colors.headerRaised }]} />
              <View style={styles.part}>
                <Text style={[type.label, styles.soft, { color: colors.onHeader }]}>You owe</Text>
                <Amount value={owe} color={colors.onHeader} style={strong} />
              </View>
            </>
          ) : (
            // Nothing owed: what you have is the total above, so name the accounts instead.
            <View style={styles.part}>
              <Text style={[type.label, styles.soft, { color: colors.onHeader }]}>{count}</Text>
              <Text numberOfLines={1} style={[type.body, { color: colors.onHeader }]}>
                {names}
              </Text>
            </View>
          )}
          <Icon name="chevron" color={colors.onHeader} size={18} />
        </View>
        {check && (
          <View style={styles.check}>
            <Icon name="warning" color={dark.warning} size={16} />
            <Text style={[type.label, styles.checkText, { color: dark.warning }]}>{check}</Text>
          </View>
        )}
      </Pressable>
      <AccountsSheet accounts={accounts} open={showAccounts} onClose={() => setShowAccounts(false)} />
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
  // Fills the foot of the card, out to its edges, so all of it takes the tap.
  accounts: {
    gap: spacing.md,
    marginTop: spacing.sm,
    marginHorizontal: -card.padding,
    marginBottom: -card.padding,
    paddingHorizontal: card.padding,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
  },
  split: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  // Sized from its content, so a long amount takes room from a short one.
  part: { flexGrow: 1, flexShrink: 1, gap: 2 },
  divider: { width: 1, alignSelf: "stretch" },
  check: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  checkText: { flex: 1 },
});
