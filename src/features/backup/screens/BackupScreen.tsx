import { format } from "date-fns";
import { useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from "react-native";

import type { BackupPreview } from "@/application/backup.service";
import { useMoney } from "@/components/Amount";
import { Button, Card } from "@/components/controls";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { folderLabel, pickBackupFile, saveBackupFile, shareBackupFile } from "@/infrastructure/backup/file-io";
import { bumpLedger, messageOf } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { spacing, type, useColors } from "@/theme";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "2 accounts, 18 categories and 4 transactions": only what there is. */
const listOf = (c: BackupPreview["here"]) => {
  const parts = [
    c.transactions && plural(c.transactions, "transaction"),
    c.accounts && plural(c.accounts, "account"),
    c.categories && plural(c.categories, "category", "categories"),
    c.budgets && plural(c.budgets, "budget"),
    c.repeatingPayments && plural(c.repeatingPayments, "repeating payment"),
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "data");
};

/** What "add what's missing" will bring in, said before it does. */
const addsText = (c: BackupPreview["willAdd"]) =>
  c.transactions + c.accounts + c.categories + c.budgets + c.repeatingPayments === 0
    ? "Nothing in this backup is missing here."
    : `Adds ${listOf(c)} that aren't on this phone, including any deleted here since the backup.`;

/** Export a backup file, or restore one (replace everything, or add what's missing). */
export function BackupScreen() {
  const colors = useColors();
  const money = useMoney();
  const lastBackupAt = useSettingsStore((s) => s.settings.lastBackupAt);
  const backupFolder = useSettingsStore((s) => s.settings.backupFolder);
  const updateSettings = useSettingsStore((s) => s.update);
  const loadSettings = useSettingsStore((s) => s.load);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const backupText = async () => ({ text: (await container().backupService.export()).text, stamp: format(new Date(), "yyyy-MM-dd-HHmm") });

  const saveToPhone = (pick = false) =>
    run(async () => {
      const { text, stamp } = await backupText();
      const folder = await saveBackupFile(text, stamp, backupFolder, pick);
      if (folder === null) return;
      await updateSettings({ lastBackupAt: new Date(), backupFolder: folder });
      showSnackbar(`Saved trace-backup-${stamp}.json to ${folderLabel(folder)}`);
    });

  // The share sheet never says whether the file was sent or the person backed out, so ask.
  const share = () =>
    run(async () => {
      const { text, stamp } = await backupText();
      if (!(await shareBackupFile(text, stamp))) throw new Error("Sharing isn't available on this device.");
      const saved = await new Promise<boolean>((resolve) =>
        Alert.alert(
          "Did the backup get saved?",
          "Trace can't tell whether the share went through. Say yes only if the file reached Drive, Files, email or a chat.",
          [
            { text: "No", style: "cancel", onPress: () => resolve(false) },
            { text: "Yes, it's saved", onPress: () => resolve(true) },
          ],
          { cancelable: true, onDismiss: () => resolve(false) },
        ),
      );
      if (saved) await updateSettings({ lastBackupAt: new Date() });
    });

  const chooseFile = () =>
    run(async () => {
      let text: string | null;
      try {
        text = await pickBackupFile();
      } catch (e) {
        throw new Error(e instanceof Error && /too large/.test(e.message) ? e.message : "Trace couldn't read that file. Try saving it to your phone first.");
      }
      if (text !== null) setPreview(await container().backupService.preview(text));
    });

  const finish = async (message: string) => {
    setPreview(null);
    await loadSettings();
    bumpLedger();
    showSnackbar(message);
  };

  const replace = () =>
    Alert.alert(
      "Replace everything on this phone?",
      `This phone's ${listOf(preview!.here)} and settings will be deleted and replaced by the backup. This can't be undone.${preview!.hereHasData ? " Export a backup first if you might need them." : ""}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Replace",
          style: "destructive",
          onPress: () => void run(async () => {
            await container().backupService.replace(preview!.file);
            await finish("Backup restored");
          }),
        },
      ],
    );

  const merge = () =>
    run(async () => {
      const { added, openingBalances, toCheck } = await container().backupService.merge(preview!.file);
      const parts = [
        added.transactions && plural(added.transactions, "transaction"),
        added.repeatingPayments && plural(added.repeatingPayments, "repeating payment"),
      ].filter(Boolean);
      const other = added.accounts + added.categories + added.budgets + openingBalances > 0;
      await finish(parts.length > 0 ? `Added ${parts.join(" and ")}` : other ? "Added what was missing" : "Nothing new in that backup");
      if (toCheck.length > 0) {
        Alert.alert(
          `Check the balance of ${toCheck.join(", ")}`,
          "The backup started with a different balance there. Trace kept this phone's, so compare what it shows now with your real balance.",
        );
      }
    });

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body}>
      <Card title="Back up">
        <Text style={[type.body, { color: colors.ink }]}>
          Trace keeps your data only on this phone. Save a backup somewhere safe so you can restore it on a new phone.
        </Text>
        <Text style={[type.label, { color: colors.inkMuted }]}>
          {lastBackupAt ? `Last exported: ${format(lastBackupAt, "d MMM yyyy, h:mm a")}` : "You haven't exported a backup yet."}
        </Text>
        <Text style={[type.label, { color: colors.warning }]}>
          The file holds all your financial data, unencrypted. Keep it somewhere private.
        </Text>
        {Platform.OS === "android" && (
          <>
            <Button label="Save to phone" icon="download" onPress={() => void saveToPhone()} disabled={busy} />
            <Text style={[type.label, { color: colors.inkMuted }]}>
              {backupFolder
                ? `Saves to ${folderLabel(backupFolder)}.`
                : "Pick a folder once. Android doesn't let apps save into Download itself, so make one inside it, like Trace."}
            </Text>
            {backupFolder && <Button label="Change folder" variant="outline" small onPress={() => void saveToPhone(true)} disabled={busy} />}
          </>
        )}
        <Button
          label={Platform.OS === "android" ? "Share…" : "Export backup"}
          icon="share"
          variant={Platform.OS === "android" ? "tonal" : "filled"}
          onPress={() => void share()}
          disabled={busy}
        />
      </Card>

      <Card title="Restore">
        {preview ? (
          <View style={styles.preview}>
            <Text style={[type.body, { color: colors.ink }]}>
              Backup from {format(preview.file.exportedAt, "d MMM yyyy")}: {plural(preview.counts.accounts, "account")},{" "}
              {plural(preview.counts.categories, "category", "categories")}, {plural(preview.counts.transactions, "transaction")}
              {preview.counts.repeatingPayments ? `, ${plural(preview.counts.repeatingPayments, "repeating payment")}` : ""}
              {preview.counts.budgets ? `, ${plural(preview.counts.budgets, "budget")}` : ""}.
            </Text>
            {preview.futureDated > 0 && (
              <Text style={[type.label, { color: colors.warning }]}>
                {`${plural(preview.futureDated, "transaction is", "transactions are")} dated after today; the phone it came from was probably set ahead. Check those dates after restoring.`}
              </Text>
            )}
            <Button
              label="Replace everything on this phone"
              variant={preview.hereHasData ? "danger" : "filled"}
              onPress={replace}
              disabled={busy}
            />
            <Text style={[type.label, { color: colors.inkMuted }]}>{"Or keep what's here and add only what's missing:"}</Text>
            {preview.balanceChanges.map((c, i) => (
              <Text key={i} style={[type.label, { color: colors.warning }]}>
                {`Adding what's missing changes the balance of ${c.name} by ${c.by > 0 ? "+" : ""}${money(c.by)}.`}
              </Text>
            ))}
            <Text style={[type.label, { color: colors.inkMuted }]}>
              {addsText(preview.willAdd)}
            </Text>
            <Button label="Add what's missing" variant={preview.hereHasData ? "filled" : "outline"} onPress={() => void merge()} disabled={busy} />
            <Button label="Cancel" variant="outline" onPress={() => setPreview(null)} disabled={busy} />
          </View>
        ) : (
          <>
            <Text style={[type.body, { color: colors.ink }]}>
              {"Pick a Trace backup file. You'll see what's in it before anything changes."}
            </Text>
            <Button label="Choose backup file" variant="outline" onPress={() => void chooseFile()} disabled={busy} />
          </>
        )}
      </Card>

      {error && (
        <Text accessibilityLiveRegion="polite" style={[type.body, styles.error, { color: colors.danger }]}>
          {error}
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingVertical: spacing.lg },
  preview: { gap: spacing.md },
  error: { marginHorizontal: spacing.lg },
});
