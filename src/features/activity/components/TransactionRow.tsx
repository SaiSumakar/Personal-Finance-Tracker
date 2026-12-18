import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Amount } from "@/components/Amount";
import { ListRow } from "@/components/controls";
import { Icon } from "@/components/Icon";
import type { Account } from "@/domain/entities/account";
import type { Category } from "@/domain/entities/category";
import type { Transaction } from "@/domain/entities/transaction";
import { paletteColor, useColors } from "@/theme";

type Props = {
  transaction: Transaction;
  accounts: Map<string, Account>;
  categories: Map<string, Category>;
  onLongPress?: () => void;
};

/** One transaction; tap to edit. */
export function TransactionRow({ transaction: t, accounts, categories, onLongPress }: Props) {
  const colors = useColors();
  const category = t.categoryId ? categories.get(t.categoryId) : undefined;
  const from = accounts.get(t.accountId)?.name ?? "Account";
  const to = t.toAccountId ? (accounts.get(t.toAccountId)?.name ?? "Account") : "";

  const title = t.type === "transfer" ? `${from} → ${to}` : (category?.name ?? "Uncategorised");
  const subtitle = t.type === "transfer" ? (t.note ?? "Transfer") : [t.note, from].filter(Boolean).join(" · ");

  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      onPress={() => router.push({ pathname: "/add", params: { id: t.id } })}
      onLongPress={onLongPress}
      chevron={false}
      left={
        t.type === "transfer" ? (
          <Icon name="transfer" color={colors.inkMuted} size={18} />
        ) : (
          <View style={[styles.dot, { backgroundColor: category ? paletteColor(colors, category.colorIndex) : colors.line }]} />
        )
      }
      right={<Amount value={t.amount} kind={t.type === "transfer" ? "plain" : t.type} />}
    />
  );
}

const styles = StyleSheet.create({
  dot: { width: 14, height: 14, borderRadius: 7, marginHorizontal: 2 },
});
