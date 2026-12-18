import { Pressable, StyleSheet, View } from "react-native";

import { Field } from "@/components/controls";

import { CATEGORY_COLOR_COUNT } from "@/domain/entities/category";
import { paletteColor, spacing, touchTarget, useColors } from "@/theme";

const NAMES = ["Lavender", "Blue", "Gold", "Chocolate", "Olive", "Magenta", "Stone", "Teal"];

/** The eight rupee-note colors. */
export function ColorPicker({ value, onChange }: { value: number; onChange: (index: number) => void }) {
  const colors = useColors();
  return (
    <Field label="Color">
      <View style={styles.row}>
        {Array.from({ length: CATEGORY_COLOR_COUNT }, (_, i) => (
          <Pressable
            key={i}
            accessibilityRole="radio"
            accessibilityLabel={NAMES[i]}
            accessibilityState={{ selected: value === i }}
            onPress={() => onChange(i)}
            style={[styles.ring, { borderColor: value === i ? colors.ink : "transparent" }]}
          >
            <View style={[styles.swatch, { backgroundColor: paletteColor(colors, i) }]} />
          </Pressable>
        ))}
      </View>
    </Field>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  ring: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  swatch: { width: 32, height: 32, borderRadius: 16 },
});
