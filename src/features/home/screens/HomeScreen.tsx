import { Pressable, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { showSnackbar } from "@/components/Snackbar";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

// Phase 0 shell. The guilloche balance header, budget and insights land in Phase 4.
export function HomeScreen() {
  const colors = useColors();
  const hidden = useSettingsStore((s) => s.settings.hideBalances);
  const toggle = useSettingsStore((s) => s.toggleHideBalances);

  return (
    <Screen title="Trace" showAdd>
      <View style={[styles.header, { backgroundColor: colors.header }]}>
        <View style={styles.row}>
          <Text style={[type.label, { color: colors.onHeader }]}>Total balance</Text>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: hidden }}
            accessibilityLabel="Hide balances"
            onPress={() => toggle().catch(() => showSnackbar("Couldn't save that setting. Try again."))}
            style={styles.eye}
          >
            <Icon name={hidden ? "hide" : "show"} color={colors.onHeader} size={20} />
          </Pressable>
        </View>
        <Amount value={0} role="balance" color={colors.onHeader} />
      </View>
      <EmptyState title="Add your first expense" body="Tap add, type the amount, pick a category. That's it." />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { marginHorizontal: spacing.lg, borderRadius: radius.lg, padding: spacing.lg },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  eye: { width: touchTarget, height: touchTarget, alignItems: "flex-end", justifyContent: "center", marginVertical: -spacing.md },
});
