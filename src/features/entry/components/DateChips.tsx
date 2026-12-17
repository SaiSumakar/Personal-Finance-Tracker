import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { format } from "date-fns";
import { Platform, StyleSheet, View } from "react-native";

import { Chip } from "@/components/controls";
import { addDays, fromLocalDay, toLocalDay, type LocalDay } from "@/domain/dates";

type Props = { value: LocalDay; today: LocalDay; onChange: (day: LocalDay) => void };

/** Today / Yesterday in one tap; any other day through the system date picker. */
export function DateChips({ value, today, onChange }: Props) {
  const yesterday = addDays(today, -1);
  const other = value !== today && value !== yesterday;

  const openAndroid = () =>
    DateTimePickerAndroid.open({
      value: fromLocalDay(value),
      mode: "date",
      onChange: (event, date) => {
        if (event.type === "set" && date) onChange(toLocalDay(date));
      },
    });

  return (
    <View style={styles.row}>
      <Chip label="Today" selected={value === today} onPress={() => onChange(today)} />
      <Chip label="Yesterday" selected={value === yesterday} onPress={() => onChange(yesterday)} />
      {Platform.OS === "ios" ? (
        <DateTimePicker
          value={fromLocalDay(value)}
          mode="date"
          display="compact"
          accessibilityLabel="Pick another date"
          onChange={(_, date) => date && onChange(toLocalDay(date))}
        />
      ) : (
        <Chip
          label={other ? format(fromLocalDay(value), "d MMM yyyy") : "Pick date"}
          selected={other}
          onPress={openAndroid}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
});
