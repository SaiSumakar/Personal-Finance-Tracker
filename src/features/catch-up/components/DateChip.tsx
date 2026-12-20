import { useState } from "react";
import { Keyboard } from "react-native";

import { Calendar } from "@/components/Calendar";
import { Chip } from "@/components/controls";
import { Sheet } from "@/components/Sheet";
import { dayLabel, type LocalDay } from "@/domain/dates";

/** The day an entry gets, changed in a calendar. */
export function DateChip({ date, max, today, onChange }: { date: LocalDay; max: LocalDay; today: LocalDay; onChange: (day: LocalDay) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Chip
        label={dayLabel(date, today)}
        hint="Changes the date"
        icon="calendar"
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title="Date">
        <Calendar
          value={date}
          max={max}
          onChange={(day) => {
            onChange(day);
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}
