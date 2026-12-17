import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { radius, spacing, type, useColors } from "@/theme";

/** Shown when there's history to lose and no recent backup (see shouldRemindBackup). */
export function BackupReminder({ neverBackedUp }: { neverBackedUp: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens backup and restore"
      onPress={() => router.push("/backup")}
      style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.warning }]}
    >
      <Icon name="share" color={colors.warning} size={20} />
      <View style={styles.text}>
        <Text style={[type.label, { color: colors.ink }]}>{neverBackedUp ? "Back up your data" : "Time for a new backup"}</Text>
        <Text style={[type.label, { color: colors.inkMuted }]}>
          {neverBackedUp ? "It lives only on this phone. Save a copy somewhere safe." : "Your last backup is over a month old."}
        </Text>
      </View>
      <Icon name="chevron" color={colors.inkMuted} size={18} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  text: { flex: 1, gap: 2 },
});
