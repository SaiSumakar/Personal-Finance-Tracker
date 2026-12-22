import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Dot, ListRow } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { UNRECORDED_ID } from "@/domain/catch-up";
import type { Account } from "@/domain/entities/account";
import type { Category } from "@/domain/entities/category";
import type { Transaction } from "@/domain/entities/transaction";
import { paletteColor, useColors } from "@/theme";

type Props = {
  transaction: Transaction;
  accounts: Map<string, Account>;
  categories: Map<string, Category>;
  onLongPress?: (transaction: Transaction) => void;
};

/** One transaction; tap to edit, or to sort out unrecorded money. */
export function TransactionRow({ transaction: t, accounts, categories, onLongPress }: Props) {
  const colors = useColors();
  const category = t.categoryId ? categories.get(t.categoryId) : undefined;
  const from = accounts.get(t.accountId)?.name ?? "Account";
  const to = t.toAccountId ? (accounts.get(t.toAccountId)?.name ?? "Account") : "";

  const title = t.type === "transfer" ? `${from} → ${to}` : (category?.name ?? "Uncategorised");
  const unrecorded = t.categoryId === UNRECORDED_ID;
  const subtitle = t.type === "transfer" ? (t.note ?? "Transfer") : [t.note ?? (unrecorded ? "What was this?" : null), from].filter(Boolean).join(" · ");

  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      onPress={() => router.push(unrecorded ? `/unrecorded/${t.id}` : { pathname: "/add", params: { id: t.id } })}
      onLongPress={onLongPress && (() => onLongPress(t))}
      chevron={false}
      left={
        t.type === "transfer" ? (
          <Icon name="transfer" color={colors.inkMuted} size={18} />
        ) : (
          // Two points either side match the 18pt transfer icon, so titles line up.
          <View style={styles.lead}>
            <Dot color={category ? paletteColor(colors, category.colorIndex) : colors.line} />
          </View>
        )
      }
      right={<Amount value={t.amount} kind={t.type === "transfer" ? "plain" : t.type} />}
    />
  );
}

const styles = StyleSheet.create({
  lead: { marginHorizontal: 2 },
});
