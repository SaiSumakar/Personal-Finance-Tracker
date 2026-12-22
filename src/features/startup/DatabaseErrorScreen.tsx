import * as SQLite from "expo-sqlite";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { DATABASE_NAME } from "@/infrastructure/database/db";
import { spacing, type, useColors } from "@/theme";

type Props = { error: unknown; onRetry: () => void };

export function DatabaseErrorScreen({ error, onRetry }: Props) {
  const colors = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const [shareFailed, setShareFailed] = useState(false);
  const detail = error instanceof Error ? error.message : String(error);

  // shortcut: shares the main file only; recent writes still in the -wal file are not included.
  const shareDatabase = async () => {
    try {
      const dir: string = SQLite.defaultDatabaseDirectory; // a plain path on native
      const uri = `${dir.startsWith("file://") ? dir : `file://${dir}`}/${DATABASE_NAME}`;
      await Sharing.shareAsync(uri, {
        dialogTitle: "Share Trace database",
      });
    } catch {
      setShareFailed(true);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={[styles.root, { paddingTop: top + spacing.xxl, paddingBottom: bottom + spacing.xl }]}
    >
      <Icon name="error" color={colors.danger} size={32} />
      <Text accessibilityRole="header" style={[type.title, styles.title, { color: colors.ink }]}>
        {"Trace couldn't open your data"}
      </Text>
      <Text style={[type.body, { color: colors.ink }]}>
        {"Your data is still on this phone and nothing has been deleted. Try again, or share the database file so it can be recovered."}
      </Text>

      <View style={styles.actions}>
        <Button icon="retry" label="Try again" onPress={onRetry} />
        <Button icon="share" label="Share database file" variant="outline" onPress={() => void shareDatabase()} />
      </View>
      {shareFailed && (
        <Text style={[type.body, { color: colors.danger }]}>{"Sharing isn't available on this device."}</Text>
      )}

      <Text style={[type.label, styles.detailLabel, { color: colors.inkMuted }]}>Technical detail</Text>
      <Text selectable style={[type.label, { color: colors.inkMuted }]}>
        {detail}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: spacing.xl, gap: spacing.md },
  title: { marginTop: spacing.sm },
  actions: { gap: spacing.sm, marginTop: spacing.md },
  detailLabel: { marginTop: spacing.xl },
});
