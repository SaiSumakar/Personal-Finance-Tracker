import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import type { AccountWithBalance } from "@/application/account.service";
import { Amount } from "@/components/Amount";
import { Dot, ListRow, SectionTitle } from "@/components/controls";
import { Sheet } from "@/components/Sheet";
import { isBelowZero, splitOwed } from "@/domain/top-up";
import { openActivity } from "@/features/activity/open-activity";
import { paletteColor, spacing, strong, useColors } from "@/theme";

/** Every account and its balance: what you have, then what you owe. The two totals make up the total balance. */
export function AccountsSheet({ accounts, open, onClose }: { accounts: AccountWithBalance[]; open: boolean; onClose: () => void }) {
  const colors = useColors();
  const { having, owing, have, owe } = splitOwed(accounts);

  const openAccount = (a: AccountWithBalance) => {
    onClose();
    // The account's own page explains what is probably missing.
    if (isBelowZero(a)) router.push(`/accounts/${a.id}`);
    else openActivity({ period: "month", accountIds: [a.id] });
  };

  const group = (title: string, list: AccountWithBalance[], total: number, sign: 1 | -1) =>
    list.length > 0 && (
      <View>
        {owing.length > 0 && (
          <View accessible accessibilityRole="header" style={styles.heading}>
            <SectionTitle>{title}</SectionTitle>
            <Amount value={total} role="label" color={colors.inkMuted} />
          </View>
        )}
        {list.map((a) => (
          <ListRow
            key={a.id}
            title={a.name}
            subtitle={a.archivedAt ? "Archived" : isBelowZero(a) ? "Check this" : undefined}
            warning={!a.archivedAt && isBelowZero(a)}
            left={<Dot color={paletteColor(colors, a.colorIndex)} size={12} />}
            right={<Amount value={sign * a.balance} style={strong} />}
            chevron={false}
            onPress={() => openAccount(a)}
          />
        ))}
      </View>
    );

  return (
    <Sheet open={open} onClose={onClose} title="Accounts">
      <View style={styles.body}>
        {group("You have", having, have, 1)}
        {group("You owe", owing, owe, -1)}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // Rows run edge to edge and bring their own padding, so the dots line up with the sheet's title.
  body: { marginHorizontal: -spacing.lg, gap: spacing.lg },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
});
