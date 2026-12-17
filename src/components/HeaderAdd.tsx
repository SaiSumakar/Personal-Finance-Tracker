import { Pressable } from "react-native";

import { Icon } from "@/components/Icon";
import { useColors } from "@/theme";

/** "+" for a stack header. */
export function HeaderAdd({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={12}>
      <Icon name="add" color={colors.accent} />
    </Pressable>
  );
}
