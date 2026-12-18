import { format } from "date-fns";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { IconButton } from "@/components/controls";
import { fromLocalDay, toLocalDay, type LocalDay } from "@/domain/dates";
import { radius, spacing, tabular, type, useColors } from "@/theme";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CELL = 44;

/** One round day in a 7-column grid. */
function DayCell({
  label,
  selected,
  today,
  disabled,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  today?: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.cellWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ selected, disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[
          styles.cell,
          selected && { backgroundColor: colors.accent },
          !selected && today && { borderColor: colors.accent, borderWidth: 1 },
        ]}
      >
        <Text
          style={[
            type.body,
            tabular,
            { color: selected ? colors.onAccent : disabled ? colors.line : colors.ink },
            (selected || today) && styles.strong,
          ]}
        >
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

/** A month grid for picking a real date. Days after `max` can't be picked. */
export function Calendar({ value, max, onChange }: { value: LocalDay; max?: LocalDay; onChange: (day: LocalDay) => void }) {
  const colors = useColors();
  const [month, setMonth] = useState(() => {
    const d = fromLocalDay(value);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const lead = (month.getDay() + 6) % 7; // Monday first
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const days = Array.from({ length }, (_, i) => toLocalDay(new Date(month.getFullYear(), month.getMonth(), i + 1)));
  const cells: (LocalDay | null)[] = [...Array<null>(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const shift = (step: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1));
  const canGoForward = !max || toLocalDay(new Date(month.getFullYear(), month.getMonth() + 1, 1)) <= max;

  return (
    <View style={styles.calendar}>
      <View style={styles.monthRow}>
        <View style={styles.flip}>
          <IconButton icon="chevron" label="Previous month" onPress={() => shift(-1)} color={colors.ink} />
        </View>
        <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
          {format(month, "MMMM yyyy")}
        </Text>
        <View style={{ opacity: canGoForward ? 1 : 0.3 }} pointerEvents={canGoForward ? "auto" : "none"}>
          <IconButton icon="chevron" label="Next month" onPress={() => shift(1)} color={colors.ink} />
        </View>
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map((d) => (
          <View key={d} style={styles.cellWrap}>
            <Text style={[type.label, styles.weekday, { color: colors.inkMuted }]}>{d.slice(0, 1)}</Text>
          </View>
        ))}
        {cells.map((day, i) =>
          day ? (
            <DayCell
              key={day}
              label={String(Number(day.slice(8)))}
              selected={day === value}
              today={day === toLocalDay(new Date())}
              disabled={!!max && day > max}
              accessibilityLabel={format(fromLocalDay(day), "EEEE d MMMM")}
              onPress={() => onChange(day)}
            />
          ) : (
            <View key={`blank-${i}`} style={styles.cellWrap} />
          ),
        )}
      </View>
    </View>
  );
}

/** Days 1 to 28 laid out like a month, for "my month starts on day N". */
export function DayOfMonthGrid({ value, onChange }: { value: number; onChange: (day: number) => void }) {
  return (
    <View style={styles.grid}>
      {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
        <DayCell
          key={day}
          label={String(day)}
          selected={day === value}
          accessibilityLabel={`Day ${day}`}
          onPress={() => onChange(day)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { gap: spacing.sm },
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  flip: { transform: [{ scaleX: -1 }] },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  // A hair under 1/7 so pixel rounding never pushes the seventh day to the next row.
  cellWrap: { width: "14.28%", alignItems: "center", paddingVertical: 2 },
  cell: { width: CELL, height: CELL, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  weekday: { paddingVertical: spacing.xs },
  strong: { fontWeight: "600" },
});
