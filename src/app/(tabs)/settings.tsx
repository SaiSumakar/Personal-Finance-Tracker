import { router } from "expo-router";
import { StyleSheet, Text } from "react-native";

import { Group, ListRow } from "@/components/controls";
import { Screen } from "@/components/Screen";
import { spacing, type, useColors } from "@/theme";

export default function SettingsRoute() {
  const colors = useColors();
  return (
    <Screen title="Settings">
      <Group title="Money">
        <ListRow title="Accounts" subtitle="Cash, bank, cards, wallets" onPress={() => router.push("/accounts")} />
        <ListRow title="Categories" subtitle="Rename, recolor, merge" onPress={() => router.push("/categories")} />
        <ListRow title="Budgets" subtitle="Monthly budget and salary day" onPress={() => router.push("/budgets")} />
      </Group>
      <Text style={[type.label, styles.privacy, { color: colors.inkMuted }]}>
        Stored only on this phone. Trace never uploads your data.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  privacy: { marginHorizontal: spacing.lg },
});
