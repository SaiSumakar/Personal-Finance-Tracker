import { format } from "date-fns";
import { router, useNavigation } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Button, Card } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { messageOf, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { radius, spacing, type, useColors } from "@/theme";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

/** Deletes everything and starts over. A page of its own: says what goes, offers a backup, then asks again. */
export function DeleteDataScreen() {
  const colors = useColors();
  const navigation = useNavigation();
  const lastBackupAt = useSettingsStore((s) => s.settings.lastBackupAt);
  const loadSettings = useSettingsStore((s) => s.load);
  const { data: counts } = useLedgerQuery(() => container().backupService.counts(), "delete-data");
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const close = () => {
    if (!busy.current) setAsking(false);
  };

  const deleteAll = async () => {
    if (busy.current) return;
    busy.current = true;
    setDeleting(true);
    setError(null);
    try {
      await container().backupService.reset();
      await loadSettings();
      // Fresh tabs (a new key), as after a first launch: nothing typed, filtered or scrolled stays behind.
      navigation.reset({ ...navigation.getState()!, index: 0, routes: [{ name: "(tabs)", key: `(tabs):reset-${Date.now()}` }] } as never);
      showSnackbar("Everything was deleted");
    } catch (e) {
      setError(messageOf(e));
      busy.current = false;
      setDeleting(false);
    }
  };

  const list = counts && [
    plural(counts.transactions, "transaction"),
    plural(counts.accounts, "account"),
    ...(counts.repeatingPayments ? [plural(counts.repeatingPayments, "repeating payment")] : []),
    `${plural(counts.categories, "category", "categories")} and ${plural(counts.budgets, "budget")}`,
    "Your settings and suggestions",
  ];

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body}>
      <Card title="What gets deleted">
        <View style={styles.list}>
          {list?.map((line) => (
            <View key={line} style={styles.line}>
              <Icon name="delete" color={colors.danger} size={18} />
              <Text style={[type.body, styles.flex, { color: colors.ink }]}>{line}</Text>
            </View>
          ))}
        </View>
        <Text style={[type.label, { color: colors.inkMuted }]}>
          Trace goes back to how it was when you first opened it: an empty Cash account, the starting categories and the default settings.
        </Text>
      </Card>

      <Card title="Keep a copy first">
        <Text style={[type.body, { color: colors.ink }]}>
          {lastBackupAt
            ? `You last exported a backup on ${format(lastBackupAt, "d MMM yyyy")}. Anything added since then isn't in it.`
            : "You have never exported a backup. Without one, there is no way to get your data back."}
        </Text>
        <Text style={[type.label, { color: colors.inkMuted }]}>Backup files you have already saved somewhere are not deleted.</Text>
        <Button label="Back up first" variant="tonal" icon="share" onPress={() => router.push("/backup")} />
      </Card>

      <View style={styles.action}>
        <Button label="Delete all data" variant="danger" icon="delete" onPress={() => setAsking(true)} />
      </View>

      <Sheet
        open={asking}
        onClose={close}
        title="Delete everything?"
        footer={
          <View style={styles.footer}>
            {error && (
              <Text accessibilityLiveRegion="polite" style={[type.label, { color: colors.danger }]}>
                {error}
              </Text>
            )}
            <Button label="Delete everything" variant="dangerFilled" icon="delete" onPress={() => void deleteAll()} busy={deleting} />
            <Button label="Cancel" variant="outline" onPress={close} disabled={deleting} />
          </View>
        }
      >
        {/* Red at 14%, as warnings elsewhere tint their badge; the words carry the meaning. */}
        <View style={[styles.warning, { backgroundColor: `${colors.danger}24` }]}>
          <Icon name="error" color={colors.danger} size={20} />
          <Text style={[type.body, styles.flex, styles.strong, { color: colors.ink }]}>This can&apos;t be undone.</Text>
        </View>
        <Text style={[type.body, { color: colors.ink }]}>
          {counts ? `${plural(counts.transactions, "transaction")}, ` : "All transactions, "}
          every account, category, budget and repeating payment, and all your settings will be deleted from this phone for good. Trace will start again as new.
        </Text>
        {!lastBackupAt && <Text style={[type.body, { color: colors.ink }]}>You have no exported backup to restore from.</Text>}
      </Sheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingVertical: spacing.lg },
  list: { gap: spacing.md },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  flex: { flex: 1 },
  strong: { fontWeight: "600" },
  action: { marginHorizontal: spacing.lg },
  warning: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderRadius: radius.md, padding: spacing.md },
  footer: { gap: spacing.sm },
});
