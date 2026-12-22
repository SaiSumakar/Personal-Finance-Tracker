import { format } from "date-fns";
import { router } from "expo-router";
import * as Updates from "expo-updates";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Button, Card } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { checkForApk, downloadApk, installedVersion, useApkUpdate } from "@/features/settings/app-update";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { spacing, type, useColors } from "@/theme";

type Status = "idle" | "checking" | "offline" | "latest" | "found";

/** Over the air: downloads it if there is one. False when there is none or it can't be reached. */
async function fetchOta(): Promise<boolean> {
  if (!Updates.isEnabled) return false;
  try {
    const { isAvailable } = await Updates.checkForUpdateAsync();
    return isAvailable && (await Updates.fetchUpdateAsync()).isNew;
  } catch {
    return false;
  }
}

/** Checks for a new APK and for an over-the-air update, and installs either. */
export function UpdatesScreen() {
  const colors = useColors();
  const apk = useApkUpdate((s) => s.apk);
  const lastBackupAt = useSettingsStore((s) => s.settings.lastBackupAt);
  // Also true when the launch check already downloaded one in the background.
  const { isUpdatePending } = Updates.useUpdates();
  const [status, setStatus] = useState<Status>(apk ? "found" : "idle");

  const check = async () => {
    setStatus("checking");
    const [found, ota] = await Promise.all([checkForApk(), fetchOta()]);
    setStatus(found === "offline" && !ota ? "offline" : found || ota ? "found" : "latest");
  };

  const restart = () => void Updates.reloadAsync().catch(() => setStatus("offline"));

  const message = {
    idle: null,
    checking: null,
    offline: { icon: "error", color: colors.warning, text: "Couldn't check right now. Make sure you're online, then try again." },
    latest: { icon: "check", color: colors.inkMuted, text: "You have the latest version." },
    found: null,
  } as const;
  const shown = isUpdatePending || apk ? null : message[status];

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body}>
      <Card title={`Trace ${installedVersion()}`}>
        <Text style={[type.body, { color: colors.ink }]}>
          Checking needs an internet connection. Trace only asks which version is newest: nothing about your money leaves this phone.
        </Text>
        {shown && (
          <View style={styles.status} accessibilityLiveRegion="polite">
            <Icon name={shown.icon} color={shown.color} size={18} />
            <Text style={[type.label, styles.statusText, { color: shown.color }]}>{shown.text}</Text>
          </View>
        )}
        <Button
          label="Check for updates"
          variant={isUpdatePending || apk ? "outline" : "filled"}
          icon="retry"
          busy={status === "checking"}
          disabled={status === "checking"}
          onPress={() => void check()}
        />
      </Card>

      {isUpdatePending && !apk && (
        <Card title="An update is ready">
          <Text style={[type.body, { color: colors.ink }]}>
            It&apos;s already downloaded. Trace restarts to use it, and your data stays as it is.
          </Text>
          <Button label="Restart to update" icon="update" onPress={restart} />
        </Card>
      )}

      {apk && (
        <Card title={`Trace ${apk.version} is available`}>
          <Text style={[type.body, { color: colors.ink }]}>
            This version needs a new install. Export a backup first: your data stays on this phone when you update, but a backup is your own copy if anything goes wrong.
          </Text>
          <Text style={[type.label, { color: lastBackupAt ? colors.inkMuted : colors.warning }]}>
            {lastBackupAt ? `Last exported: ${format(lastBackupAt, "d MMM yyyy, h:mm a")}` : "You haven't exported a backup yet."}
          </Text>
          <View style={styles.actions}>
            <Button label="Back up first" variant="outline" icon="backup" onPress={() => router.push("/backup")} />
            <Button label="Download Trace.apk" icon="download" onPress={() => downloadApk(apk)} />
          </View>
          <Text style={[type.label, { color: colors.inkMuted }]}>
            Your browser downloads it. Open the file and tap Install to update over this version. If Android asks, allow your browser to install apps.
          </Text>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingVertical: spacing.lg },
  status: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  statusText: { flex: 1 },
  actions: { gap: spacing.sm },
});
