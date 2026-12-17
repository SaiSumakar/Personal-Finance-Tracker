import { format } from "date-fns";
import { router } from "expo-router";
import { StyleSheet, Switch, Text } from "react-native";

import { Group, ListRow } from "@/components/controls";
import { Screen } from "@/components/Screen";
import { showSnackbar } from "@/components/Snackbar";
import { messageOf } from "@/features/ledger/ledger.store";
import { authenticate, canUseAppLock } from "@/features/lock/app-lock";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { spacing, type, useColors } from "@/theme";

export default function SettingsRoute() {
  const colors = useColors();
  const { appLock, lastBackupAt } = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);

  // Turning the lock on or off both need the person to prove it's them.
  const toggleLock = async (on: boolean) => {
    try {
      if (on && !(await canUseAppLock())) {
        showSnackbar("Set up a screen lock (PIN, pattern or fingerprint) on your phone first.");
        return;
      }
      if (!(await authenticate(on ? "Turn on app lock" : "Turn off app lock"))) return;
      await update({ appLock: on });
      showSnackbar(on ? "App lock on" : "App lock off");
    } catch (e) {
      showSnackbar(messageOf(e));
    }
  };

  return (
    <Screen title="Settings">
      <Group title="Money">
        <ListRow title="Accounts" subtitle="Cash, bank, cards, wallets" onPress={() => router.push("/accounts")} />
        <ListRow title="Categories" subtitle="Rename, recolor, merge" onPress={() => router.push("/categories")} />
        <ListRow title="Budgets" subtitle="Monthly budget and salary day" onPress={() => router.push("/budgets")} />
      </Group>
      <Group title="Privacy & data">
        <ListRow
          title="App lock"
          subtitle="Ask for fingerprint, face or PIN to open Trace"
          right={
            <Switch
              accessibilityLabel="App lock"
              value={appLock}
              onValueChange={(on) => void toggleLock(on)}
              trackColor={{ true: colors.accent, false: colors.line }}
            />
          }
        />
        <ListRow
          title="Backup & restore"
          subtitle={lastBackupAt ? `Last backup ${format(lastBackupAt, "d MMM yyyy")}` : "Never backed up"}
          onPress={() => router.push("/backup")}
        />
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
