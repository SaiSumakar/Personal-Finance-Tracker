import { format } from "date-fns";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Group, ListRow, SectionTitle, Segmented } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { container } from "@/di/container";
import { shouldRemindBackup } from "@/domain/backup";
import { today } from "@/domain/dates";
import type { Theme } from "@/domain/entities/settings";
import { notifyError, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { spacing, type, useColors } from "@/theme";

const THEME_OPTIONS = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

export default function SettingsRoute() {
  const colors = useColors();
  const { theme, lastBackupAt, showQuickCards } = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const { data: oldest } = useLedgerQuery(() => container().transactionService.oldestDate(), "oldest");
  const remind = oldest !== undefined && shouldRemindBackup(lastBackupAt, oldest, today());

  const setTheme = (next: Theme) => update({ theme: next }).catch(notifyError);

  return (
    <Screen title="Settings">
      <Group title="Money">
        <ListRow title="Accounts" subtitle="Cash, bank, cards, wallets" onPress={() => router.push("/accounts")} />
        <ListRow title="Categories" subtitle="Rename, recolor, merge" onPress={() => router.push("/categories")} />
        <ListRow title="Budgets" subtitle="Monthly budget and the day your month starts" onPress={() => router.push("/budgets")} />
      </Group>

      <View style={styles.block}>
        <SectionTitle>Appearance</SectionTitle>
        <Segmented options={THEME_OPTIONS} value={theme} onChange={(t) => void setTheme(t)} />
      </View>

      <Group title="Home">
        <ListRow
          title="Quick cards"
          subtitle="Add purchases you make often with one tap"
          on={showQuickCards}
          onPress={() => void update({ showQuickCards: !showQuickCards }).catch(notifyError)}
        />
      </Group>

      <Group title="Your data">
        <ListRow
          title="Backup & restore"
          subtitle={lastBackupAt ? `Last backup ${format(lastBackupAt, "d MMM yyyy")}` : "Never backed up"}
          onPress={() => router.push("/backup")}
        />
      </Group>
      {remind && (
        <View style={styles.warning}>
          <Icon name="warning" color={colors.warning} size={16} />
          <Text style={[type.label, styles.warningText, { color: colors.warning }]}>
            {lastBackupAt
              ? "Your last backup is over a month old. Export a new one to keep recent entries safe."
              : "Your data lives only on this phone. Export a backup so you don't lose it."}
          </Text>
        </View>
      )}

      <Group title="Start over">
        <ListRow
          title="Delete all data"
          subtitle="Erase everything and go back to a new app"
          left={<Icon name="delete" color={colors.danger} size={20} />}
          onPress={() => router.push("/delete-data")}
        />
      </Group>

      <Text style={[type.label, styles.privacy, { color: colors.inkMuted }]}>
        Stored only on this phone. Trace never uploads your data.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { marginHorizontal: spacing.lg, marginBottom: spacing.xl, gap: spacing.sm },
  warning: { flexDirection: "row", gap: spacing.sm, marginHorizontal: spacing.lg + spacing.xs, marginTop: -spacing.md, marginBottom: spacing.xl },
  warningText: { flex: 1 },
  privacy: { marginHorizontal: spacing.lg },
});
