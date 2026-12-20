import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Amount, useMoney } from "@/components/Amount";
import { Icon } from "@/components/Icon";
import { container } from "@/di/container";
import { today } from "@/domain/dates";
import type { Account } from "@/domain/entities/account";
import type { Category } from "@/domain/entities/category";
import type { QuickCard } from "@/domain/quick-entry";
import { confirmAdded } from "@/features/activity/transaction-actions";
import { notifyError } from "@/features/ledger/ledger.store";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

/** How long a card shows its tick and ignores taps, so a double tap adds once. */
const ADDED_MS = 1500;
/** Small to look at, full size to touch. */
const HEIGHT = 32;
const HIT_SLOP = (touchTarget - HEIGHT) / 2;

type Props = { cards: QuickCard[]; accounts: Account[]; categories: Category[] };

/**
 * Purchases made often (chai, the metro): one tap adds the same one again for today, with Undo.
 * A convenience, so it stays quieter than the cards around it.
 */
export function QuickCards({ cards, accounts, categories }: Props) {
  const colors = useColors();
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
        const account = accounts.find((a) => a.id === accountId)?.name;
        confirmAdded(created, `Added ${name} ${money(amount)}${account ? ` from ${account}` : ""}`);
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
        const done = added.includes(card.key);
        return (
          <Pressable
            key={card.key}
            accessibilityRole="button"
            accessibilityLabel={`Add ${name}, ${money(card.amount)}, for today`}
            accessibilityState={{ disabled: done }}
            onPress={() => add(card, name)}
            hitSlop={{ top: HIT_SLOP, bottom: HIT_SLOP }}
            style={({ pressed }) => [styles.card, { borderColor: colors.line, backgroundColor: pressed ? colors.track : "transparent" }]}
          >
            <Icon name={done ? "check" : "add"} color={done ? colors.income : colors.inkMuted} size={14} />
            <Text numberOfLines={1} style={[type.label, styles.name, { color: colors.inkMuted }]}>
              {name}
            </Text>
            <Amount value={card.amount} role="label" color={colors.inkMuted} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.sm, rowGap: HIT_SLOP * 2, marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  card: {
    minHeight: HEIGHT,
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  name: { flexShrink: 1 },
});
