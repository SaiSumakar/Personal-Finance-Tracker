import { format } from "date-fns";
import { StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Card } from "@/components/controls";
import { daysBetween, fromLocalDay, type LocalDay } from "@/domain/dates";
import type { Upcoming } from "@/domain/insights";
import { radius, spacing, tabular, type, useColors } from "@/theme";

/** Shown before "and N more". */
const MAX_ROWS = 4;

function when(due: LocalDay, today: LocalDay): string {
  const days = daysBetween(today, due);
  if (days < 0) return `Was due ${format(fromLocalDay(due), "d MMM")}`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `In ${days} days`;
}

/** Regular payments expected soon (found from history: same note, about monthly). */
export function ComingUpCard({ upcoming, today }: { upcoming: Upcoming[]; today: LocalDay }) {
  const colors = useColors();
  if (upcoming.length === 0) return null;
  const shown = upcoming.slice(0, MAX_ROWS);

  return (
    <Card title="Coming up">
      <View style={styles.list}>
        {shown.map((u) => {
          const date = fromLocalDay(u.due);
          const late = daysBetween(today, u.due) < 0;
          return (
            <View key={`${u.name}:${u.due}`} style={styles.row}>
              <View style={[styles.tile, { backgroundColor: late ? `${colors.warning}24` : colors.track }]}>
                <Text style={[type.title, tabular, { color: late ? colors.warning : colors.ink }]}>{format(date, "d")}</Text>
                <Text style={[styles.month, { color: late ? colors.warning : colors.inkMuted }]}>{format(date, "MMM").toUpperCase()}</Text>
              </View>
              <View style={styles.text}>
                <Text numberOfLines={1} style={[type.body, styles.name, { color: colors.ink }]}>
                  {u.name.charAt(0).toUpperCase() + u.name.slice(1)}
                </Text>
                <Text style={[type.label, { color: late ? colors.warning : colors.inkMuted }]}>{when(u.due, today)}</Text>
              </View>
              <Amount value={u.amount} />
            </View>
          );
        })}
      </View>
      <Text style={[type.label, { color: colors.inkMuted }]}>
        {upcoming.length > MAX_ROWS ? `And ${upcoming.length - MAX_ROWS} more. ` : ""}
        Based on payments that repeat monthly with the same note.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  tile: { width: 48, height: 52, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  month: { fontSize: 10, lineHeight: 12, fontWeight: "700", letterSpacing: 0.6 },
  text: { flex: 1, gap: 2 },
  name: { fontWeight: "500" },
});
