import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "@/components/Icon";
import { spacing, type, useColors } from "@/theme";

type Props = { icon: IconName; label: string; value: string; onPress?: () => void; active?: boolean };

/** Icon, label and value on one line; with `onPress` it opens a picker. Sits in a rounded group. */
export function DetailRow({ icon, label, value, onPress, active = false }: Props) {
  const colors = useColors();
  return (
    <Pressable
      accessible
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={`${label}: ${value}`}
      android_ripple={onPress && { color: colors.track }}
      disabled={!onPress}
      onPress={onPress}
      style={[styles.detail, active && { backgroundColor: colors.accentSoft }]}
    >
      <Icon name={icon} color={active ? colors.accent : colors.inkMuted} size={20} />
      <Text style={[type.body, { color: colors.inkMuted }]}>{label}</Text>
      <Text numberOfLines={1} style={[type.body, styles.value, { color: active ? colors.accent : colors.ink }]}>
        {value}
      </Text>
      {onPress && <Icon name="chevron" color={active ? colors.accent : colors.inkMuted} size={18} />}
    </Pressable>
  );
}

/** The hairline between detail rows, starting under the label. */
export function DetailDivider() {
  const colors = useColors();
  return <View style={[styles.divider, { backgroundColor: colors.line }]} />;
}

const styles = StyleSheet.create({
  detail: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg },
  value: { flex: 1, textAlign: "right", fontWeight: "500" },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: spacing.lg + 20 + spacing.md },
});
