import { useRef, type ComponentRef, type Ref } from "react";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";

import { useInputColors } from "@/components/controls";
import { cleanAmountInput } from "@/domain/quick-entry";
import { spacing, tabular, useColors } from "@/theme";

type Input = ComponentRef<typeof TextInput>;
type Props = { value: string; onChange: (text: string) => void; ref?: Ref<Input> };

/** The big centred amount of a sheet. A tap anywhere on its row starts typing. */
export function AmountInput({ value, onChange, ref }: Props) {
  const colors = useColors();
  const inputColors = useInputColors();
  const input = useRef<Input>(null);
  return (
    <Pressable accessible={false} onPress={() => input.current?.focus()} style={styles.row}>
      <Text style={[styles.currency, { color: value ? colors.ink : colors.inkMuted }]}>₹</Text>
      <TextInput
        ref={(node) => {
          input.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        accessibilityLabel="Amount"
        value={value}
        onChangeText={(t) => onChange(cleanAmountInput(t))}
        placeholder="0"
        {...inputColors}
        keyboardType="decimal-pad"
        inputMode="decimal"
        returnKeyType="done"
        style={[styles.amount, tabular, { color: colors.ink }]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, paddingVertical: spacing.sm },
  currency: { fontSize: 32, lineHeight: 40, fontWeight: "500" },
  amount: { fontSize: 48, lineHeight: 56, fontWeight: "700", minWidth: 48, paddingVertical: 0, textAlign: "center" },
});
