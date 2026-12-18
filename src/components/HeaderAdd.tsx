import { Pressable } from "react-native";

import { Icon } from "@/components/Icon";
import { useColors } from "@/theme";

/** "+" for a stack header. */
export function HeaderAdd({ label, onPress, size }: { label: string; onPress: () => void; size?: number }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={12}>
      <Icon name="add" color={colors.accent} size={size} />
    </Pressable>
  );
}
