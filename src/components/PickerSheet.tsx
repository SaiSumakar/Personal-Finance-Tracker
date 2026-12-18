import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { radius, spacing, type, useColors } from "@/theme";

export type PickerItem = { id: string; label: string; color?: string; detail?: ReactNode };

/** A sheet listing choices; tapping one picks it and closes the sheet. */
export function PickerSheet({
  open,
  title,
  items,
  selectedId,
  onPick,
  onClose,
}: {
  open: boolean;
  title: string;
  items: PickerItem[];
  selectedId: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <View style={styles.list}>
        {items.map((item) => {
          const selected = item.id === selectedId;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              android_ripple={{ color: colors.track }}
              onPress={() => {
                onPick(item.id);
                onClose();
              }}
              style={[styles.row, selected && { backgroundColor: colors.accentSoft }]}
            >
              {item.color && <View style={[styles.dot, { backgroundColor: item.color }]} />}
              <Text numberOfLines={1} style={[type.body, styles.label, { color: colors.ink }, selected && styles.strong]}>
                {item.label}
              </Text>
              {item.detail}
              <View style={styles.check}>{selected && <Icon name="check" color={colors.accent} size={20} />}</View>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs },
  row: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  label: { flex: 1 },
  strong: { fontWeight: "600" },
  check: { width: 20 },
});
