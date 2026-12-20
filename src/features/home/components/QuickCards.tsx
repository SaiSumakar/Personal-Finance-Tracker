import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { AccountWithBalance } from "@/application/account.service";
import { useMoney } from "@/components/Amount";
import { PILL_ROW_GAP, QuickPill } from "@/components/QuickPill";
import { container } from "@/di/container";
import { today } from "@/domain/dates";
import type { Category } from "@/domain/entities/category";
import type { QuickCard } from "@/domain/quick-entry";
import { isBelowZero } from "@/domain/top-up";
import { confirmAdded } from "@/features/activity/transaction-actions";
import { notifyError } from "@/features/ledger/ledger.store";
import { spacing } from "@/theme";

/** How long a card shows its tick and ignores taps, so a double tap adds once. */
const ADDED_MS = 1500;

type Props = { cards: QuickCard[]; accounts: AccountWithBalance[]; categories: Category[] };

/**
 * Purchases made often (chai, the metro): one tap adds the same one again for today, with Undo.
 * A convenience, so it stays quieter than the cards around it.
 */
export function QuickCards({ cards, accounts, categories }: Props) {
  const money = useMoney();
  // The ref blocks a second tap before the state has rendered.
  const resting = useRef(new Set<string>());
  const [added, setAdded] = useState<string[]>([]);
  if (cards.length === 0) return null;

  const release = (key: string) => {
    resting.current.delete(key);
    setAdded([...resting.current]);
  };

  const add = (card: QuickCard, name: string) => {
    if (resting.current.has(card.key)) return;
    resting.current.add(card.key);
    const { amount, categoryId, accountId, note } = card;
    container()
      .transactionService.create({ type: "expense", amount, categoryId, accountId, note, date: today() })
      .then((created) => {
        setAdded([...resting.current]);
        setTimeout(() => release(card.key), ADDED_MS);
        const account = accounts.find((a) => a.id === accountId);
        const below = account && isBelowZero({ ...account, balance: account.balance - amount });
        const from = account ? ` from ${account.name}${below ? ", which is below zero" : ""}` : "";
        confirmAdded(created, `Added ${name} ${money(amount)}${from}`);
      })
      .catch((error: unknown) => {
        release(card.key);
        notifyError(error);
      });
  };

  return (
    <View style={styles.row}>
      {cards.map((card) => {
        const text = card.note ?? categories.find((c) => c.id === card.categoryId)?.name ?? "Expense";
        const name = text.charAt(0).toUpperCase() + text.slice(1);
        return (
          <QuickPill key={card.key} name={name} amount={card.amount} hint="for today" done={added.includes(card.key)} onPress={() => add(card, name)} />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.sm, rowGap: PILL_ROW_GAP, marginHorizontal: spacing.lg, marginBottom: spacing.lg },
});
