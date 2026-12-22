import { StyleSheet, Text, View } from "react-native";

import { spacing, type, useColors } from "@/theme";

export function EmptyState({ title, body }: { title: string; body: string }) {
  const colors = useColors();
  return (
    <View style={styles.box}>
      <Text style={[type.title, { color: colors.ink }]}>{title}</Text>
      <Text style={[type.body, styles.body, { color: colors.inkMuted }]}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xl },
  body: { marginTop: spacing.xs },
});
