import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import type { KeypadKey } from "@/domain/quick-entry";
import { radius, spacing, type, useColors } from "@/theme";

const ROWS: KeypadKey[][] = [
  ["1", "2", "3", "back"],
  ["4", "5", "6", "+"],
  ["7", "8", "9", "-"],
];

const LABELS: Partial<Record<KeypadKey, string>> = {
  back: "Delete",
  "+": "Plus",
  "-": "Minus",
  ".": "Decimal point",
};

type Props = {
  onKey: (key: KeypadKey) => void;
  onSave: () => void;
  saveLabel: string;
  saving: boolean;
};

/** Amount keypad: digits, simple sums, and Save. Long-press delete clears. */
export function Keypad({ onKey, onSave, saveLabel, saving }: Props) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();

  const key = (k: KeypadKey) => (
    <Pressable
      key={k}
      accessibilityRole="button"
      accessibilityLabel={LABELS[k] ?? k}
      onPress={() => onKey(k)}
      onLongPress={k === "back" ? () => onKey("clear") : undefined}
      style={({ pressed }) => [styles.key, { backgroundColor: pressed ? colors.line : colors.surface }]}
    >
      {k === "back" ? (
        <Icon name="backspace" color={colors.ink} />
      ) : (
        <Text style={[type.title, styles.keyText, { color: colors.ink }]}>{k === "-" ? "−" : k}</Text>
      )}
    </Pressable>
  );

  return (
    <View style={[styles.pad, { backgroundColor: colors.ground, borderColor: colors.line, paddingBottom: bottom + spacing.sm }]}>
      {ROWS.map((row, i) => (
        <View key={i} style={styles.row}>
          {row.map(key)}
        </View>
      ))}
      <View style={styles.row}>
        {key(".")}
        {key("0")}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: saving }}
          disabled={saving}
          onPress={onSave}
          style={({ pressed }) => [styles.key, styles.save, { backgroundColor: colors.accent, opacity: pressed || saving ? 0.8 : 1 }]}
        >
          <Text style={[type.title, { color: colors.onAccent }]}>{saveLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { gap: spacing.sm, padding: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: "row", gap: spacing.sm },
  key: { flex: 1, height: 52, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  keyText: { fontSize: 22 },
  save: { flex: 2 },
});
