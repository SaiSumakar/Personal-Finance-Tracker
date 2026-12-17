import { Pressable, StyleSheet, Text, View } from "react-native";

import { CATEGORY_COLOR_COUNT } from "@/domain/entities/category";
import { paletteColor, spacing, touchTarget, type, useColors } from "@/theme";

const NAMES = ["Lavender", "Blue", "Gold", "Chocolate", "Olive", "Magenta", "Stone", "Teal"];

/** The eight rupee-note colors. */
export function ColorPicker({ value, onChange }: { value: number; onChange: (index: number) => void }) {
  const colors = useColors();
  return (
    <View style={styles.wrap}>
      <Text style={[type.label, { color: colors.inkMuted }]}>Color</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  ring: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  swatch: { width: 32, height: 32, borderRadius: 16 },
});
