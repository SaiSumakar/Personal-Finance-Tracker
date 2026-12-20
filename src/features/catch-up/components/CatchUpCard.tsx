import { format } from "date-fns";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Button, Card, IconButton } from "@/components/controls";
import { showSnackbar } from "@/components/Snackbar";
import type { MissedDays } from "@/domain/catch-up";
import { addDays, fromLocalDay, type LocalDay } from "@/domain/dates";
import { notifyError } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { spacing, type, useColors } from "@/theme";

/** "Not now" keeps the card away for this many days. */
const SNOOZE_DAYS = 2;

const short = (day: LocalDay) => format(fromLocalDay(day), "EEE d MMM");

/** Home's way back in after some quiet days. States the gap and what it means; no blame, no streaks. */
export function CatchUpCard({ missed, today }: { missed: MissedDays; today: LocalDay }) {
  const colors = useColors();
  const { settings, update } = useSettingsStore();

  const settle = () => {
    const { caughtUpTo, catchUpDraft } = settings;
    update({ caughtUpTo: missed.last, catchUpDraft: { items: [], quiet: [] } })
      .then(() =>
        showSnackbar(missed.long ? "Skipped those days" : `${missed.count} days marked as no spending`, {
          label: "Undo",
          onPress: () => void update({ caughtUpTo, catchUpDraft }).catch(notifyError),
        }),
      )
      .catch(notifyError);
  };

  return (
    <Card
      title={`Catch up on ${missed.count} days`}
      action={
        <View style={styles.close}>
          <IconButton icon="close" label="Not now" onPress={() => void update({ catchUpSnoozedTo: addDays(today, SNOOZE_DAYS) }).catch(notifyError)} />
        </View>
      }
    >
      <Text style={[type.body, { color: colors.inkMuted }]}>
        Nothing is recorded from {short(missed.first)} to {short(missed.last)}, so your spending may look lower than it was.
      </Text>
      <View style={styles.actions}>
        <Button label="Catch up" variant="tonal" onPress={() => router.push("/catch-up")} />
        <Button label={missed.long ? "Skip these days" : "I spent nothing"} variant="outline" onPress={settle} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  // The button's 48dp target shouldn't make the title row taller than other cards'.
  close: { marginVertical: -spacing.md, marginRight: -spacing.md },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
