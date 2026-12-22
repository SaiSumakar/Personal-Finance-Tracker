import { format } from "date-fns";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Group, ListRow } from "@/components/controls";
import { Icon, type IconName } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { container } from "@/di/container";
import { shouldRemindBackup } from "@/domain/backup";
import { today } from "@/domain/dates";
import type { Theme } from "@/domain/entities/settings";
import { notifyError, useLedgerQuery } from "@/features/ledger/ledger.store";
import { installedVersion, useApkUpdate } from "@/features/settings/app-update";
import { sendFeedback } from "@/features/settings/feedback";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

const THEME_OPTIONS = [
  { value: "system", label: "System", icon: "phone" },
  { value: "light", label: "Light", icon: "light" },
  { value: "dark", label: "Dark", icon: "dark" },
] as const;

export default function SettingsRoute() {
  const colors = useColors();
  const { theme, lastBackupAt, showQuickCards } = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const apk = useApkUpdate((s) => s.apk);
  const { data: oldest } = useLedgerQuery(() => container().transactionService.oldestDate(), "oldest");
  const remind = oldest !== undefined && shouldRemindBackup(lastBackupAt, oldest, today());

  const setTheme = (next: Theme) => update({ theme: next }).catch(notifyError);

  const rowIcon = (name: IconName, color = colors.inkMuted) => <Icon name={name} color={color} size={22} />;
  const backedUp = lastBackupAt ? `Last exported ${format(lastBackupAt, "d MMM yyyy")}` : "Never exported";
  const backupAdvice = lastBackupAt ? "Export a new one to keep recent entries safe." : "Export a backup so you don't lose your data.";

  // Most used first, hardest to undo last.
  return (
    <Screen title="Settings">
      <Group title="Money">
        <ListRow left={rowIcon("wallet")} title="Accounts" subtitle="Cash, bank, cards, wallets" onPress={() => router.push("/accounts")} />
        <ListRow left={rowIcon("category")} title="Categories" subtitle="Rename, recolor, merge" onPress={() => router.push("/categories")} />
        <ListRow left={rowIcon("budget")} title="Budgets" subtitle="Monthly budget and the day your month starts" onPress={() => router.push("/budgets")} />
        <ListRow left={rowIcon("repeat")} title="Repeating payments" subtitle="Rent, subscriptions, salary" onPress={() => router.push("/repeating")} />
      </Group>

      <Group title="App">
        <View style={[styles.theme, { backgroundColor: colors.surface }]}>
          {rowIcon("theme")}
          <View style={styles.themeText}>
            <Text style={[type.body, { color: colors.ink }]}>Theme</Text>
            <Text style={[type.label, { color: colors.inkMuted }]}>{THEME_OPTIONS.find((o) => o.value === theme)?.label}</Text>
          </View>
          <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={styles.themeOptions}>
            {THEME_OPTIONS.map(({ value, label, icon }) => {
              const selected = value === theme;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityLabel={`${label} theme`}
                  accessibilityState={{ checked: selected }}
                  onPress={() => void setTheme(value)}
                  style={styles.themeOption}
                >
                  {({ pressed }) => (
                    <View
                      style={[
                        styles.themeCircle,
                        { borderColor: colors.line },
                        pressed && { backgroundColor: colors.track },
                        selected && { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                      ]}
                    >
                      <Icon name={icon} color={selected ? colors.accent : colors.inkMuted} size={20} />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>
        <ListRow
          left={rowIcon("quick")}
          title="Quick cards on Home"
          subtitle="Add common purchases in a tap"
          on={showQuickCards}
          onPress={() => void update({ showQuickCards: !showQuickCards }).catch(notifyError)}
        />
      </Group>

      <Group title="About">
        <ListRow
          left={rowIcon("update", apk ? colors.warning : colors.inkMuted)}
          title="Check for updates"
          subtitle={apk ? `Trace ${apk.version} is available` : `Version ${installedVersion()}`}
          warning={apk !== null}
          onPress={() => router.push("/updates")}
        />
        <ListRow
          left={rowIcon("feedback")}
          title="Send feedback"
          subtitle="Email a problem or an idea"
          chevron={false}
          onPress={() => void sendFeedback()}
        />
      </Group>

      <Group title="Your data">
        <ListRow
          left={rowIcon("backup")}
          title="Backup & restore"
          subtitle={remind ? `${backedUp}. ${backupAdvice}` : backedUp}
          warning={remind}
          onPress={() => router.push("/backup")}
        />
        <ListRow
          left={rowIcon("delete", colors.danger)}
          title="Delete all data"
          subtitle="Erase everything and start over"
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
  // Matches ListRow's padding, so the icons line up.
  theme: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
  themeText: { flex: 1, gap: 2 },
  // 40 to see, 48 to touch; the spare 4 all round hangs outside, so the row is as tall as its neighbours.
  themeOptions: { flexDirection: "row", margin: -spacing.xs },
  themeOption: { width: touchTarget, height: touchTarget, alignItems: "center", justifyContent: "center" },
  themeCircle: { width: 40, height: 40, borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  // Pulled up under "Your data": it is that group's note.
  privacy: { marginHorizontal: spacing.lg * 2, marginTop: -spacing.md },
});
