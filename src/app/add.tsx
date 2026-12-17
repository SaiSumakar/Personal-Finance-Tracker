import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { spacing, touchTarget, type, useColors } from "@/theme";

// Quick-add sheet. The real entry flow lands in Phase 3 (docs/REBUILD_PLAN.md §4).
export default function AddRoute() {
  const colors = useColors();
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
          Add transaction
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={styles.close}>
          <Icon name="close" color={colors.inkMuted} />
        </Pressable>
      </View>
      <Text style={[type.body, { color: colors.inkMuted }]}>Quick entry is coming next.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { padding: spacing.lg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  close: { width: touchTarget, height: touchTarget, alignItems: "center", justifyContent: "center" },
});
