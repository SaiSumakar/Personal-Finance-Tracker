import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { LayoutAnimationConfig } from "react-native-reanimated";

import { Chip, useInputColors } from "@/components/controls";
import { Reflow } from "@/components/motion";
import type { Category } from "@/domain/entities/category";
import { amountError, minorToInput, parseMoney } from "@/domain/money";
import { cleanAmountInput } from "@/domain/quick-entry";
import { card, paletteColor, spacing, tabular, touchTarget, type, useColors } from "@/theme";

/** Category chips shown before "More", as in the add sheet. */
const TOP_CATEGORIES = 5;

type Props = {
  /** Likeliest first. */
  categories: Category[];
  /** Says what picking a category does, e.g. "Pick a category to add it to Wed 16." */
  hint: string;
  onAdd: (entry: { amount: number; categoryId: string; note: string | null }) => void;
  /** Told when there is an amount that isn't added yet, so leaving can't lose it unnoticed. */
  onPending?: (pending: boolean) => void;
  /** The most that can be entered; offered as a one-tap amount. */
  max?: { amount: number; label: string; error: string };
  /** More choices under the categories (account, date). */
  children?: ReactNode;
};

/** Amount, optional note, then a category tap adds it and clears the fields, with the keyboard still up. */
export function Composer({ categories, hint, onAdd, onPending, max, children }: Props) {
  const colors = useColors();
  const inputColors = useInputColors();
  const [text, setText] = useState("");
  const amountInput = useRef<ComponentRef<typeof TextInput>>(null);
  const noteInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? categories : categories.slice(0, TOP_CATEGORIES);

  const enter = (next: string) => {
    setText(next);
    setError(null);
    onPending?.(next !== "");
  };

  const add = (categoryId: string) => {
    const amount = parseMoney(text);
    if (!amount) return setError(text ? amountError(text, "Enter an amount more than zero.") : "Enter an amount first.");
    if (max && amount > max.amount) return setError(max.error);
    onAdd({ amount, categoryId, note: note.trim() || null });
    enter("");
    setNote("");
    // After a note, the next thing to type is an amount again.
    if (noteInput.current?.isFocused()) amountInput.current?.focus();
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <View style={styles.amountRow}>
        <Text style={[type.balance, { color: text ? colors.ink : colors.inkMuted }]}>₹</Text>
        <TextInput
          ref={amountInput}
          accessibilityLabel="Amount"
          value={text}
          onChangeText={(t) => enter(cleanAmountInput(t))}
          placeholder="0"
          {...inputColors}
          keyboardType="decimal-pad"
          inputMode="decimal"
          style={[type.balance, tabular, styles.amount, { color: colors.ink }]}
        />
        {max && <Chip label={max.label} onPress={() => enter(minorToInput(max.amount))} />}
      </View>
      <TextInput
        ref={noteInput}
        accessibilityLabel="Note"
        placeholder="Add a note"
        {...inputColors}
        value={note}
        onChangeText={setNote}
        maxLength={200}
        style={[type.body, styles.note, { color: colors.ink, borderColor: colors.line }]}
      />
      <View style={styles.wrap}>
        <LayoutAnimationConfig skipEntering>
          {visible.map((c) => (
            <Reflow key={c.id} fadeOut={false}>
              <Chip label={c.name} color={paletteColor(colors, c.colorIndex)} onPress={() => add(c.id)} />
            </Reflow>
          ))}
          {categories.length > TOP_CATEGORIES && (
            <Reflow key="more" fadeOut={false}>
              <Chip label={showAll ? "Fewer" : `${categories.length - TOP_CATEGORIES} more`} onPress={() => setShowAll(!showAll)} />
            </Reflow>
          )}
        </LayoutAnimationConfig>
      </View>
      <Text accessibilityLiveRegion="polite" style={[type.label, { color: error ? colors.danger : colors.inkMuted }]}>
        {error ?? hint}
      </Text>
      {children && <View style={[styles.wrap, styles.more, { borderColor: colors.line }]}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...card, gap: spacing.md },
  amountRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  amount: { flex: 1, minHeight: touchTarget, paddingVertical: 0, paddingHorizontal: 0 },
  note: { minHeight: touchTarget, paddingVertical: 0, paddingHorizontal: 0, borderTopWidth: StyleSheet.hairlineWidth },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  more: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
});
