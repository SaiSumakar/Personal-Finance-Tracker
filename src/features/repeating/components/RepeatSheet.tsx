import { format } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button, IconButton, Segmented } from "@/components/controls";
import { Icon, type IconName } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { fromLocalDay, type LocalDay } from "@/domain/dates";
import { REPEAT_UNITS, type Repeat, type RepeatUnit } from "@/domain/entities/repeating";
import { nextAfter, repeatLabel, repeatOn } from "@/domain/repeating";
import { radius, spacing, strong, tabular, type, useColors } from "@/theme";

export type Rhythm = Pick<Repeat, "unit" | "every">;

const PRESETS: Rhythm[] = [
  { unit: "week", every: 1 },
  { unit: "month", every: 1 },
  { unit: "year", every: 1 },
];
const UNIT_LABELS: Record<RepeatUnit, string> = { day: "Days", week: "Weeks", month: "Months", year: "Years" };
const UNIT_OPTIONS = REPEAT_UNITS.map((value) => ({ value, label: UNIT_LABELS[value] }));
/** Where a custom gap starts: a 28-day recharge, a fortnight, a quarter. */
const FIRST_GUESS: Record<RepeatUnit, number> = { day: 28, week: 2, month: 3, year: 2 };
const MAX_EVERY = 365;

const customOf = (r: Rhythm | null) => (r && (r.every !== 1 || r.unit === "day") ? { unit: r.unit, every: r.every } : null);
const shortDay = (day: LocalDay) => format(fromLocalDay(day), "d MMM");

type Props = {
  open: boolean;
  value: Rhythm | null;
  /** The date the repeats are counted from. */
  start: LocalDay;
  /** Offers "Never", which gives null. */
  allowNever?: boolean;
  onPick: (value: Rhythm | null) => void;
  onClose: () => void;
};

/** How often something repeats: one tap for the common ones, or a gap of your own. */
export function RepeatSheet({ open, value, start, allowNever = false, onPick, onClose }: Props) {
  const [custom, setCustom] = useState<Rhythm | null>(() => customOf(value));
  // Closed without Done: it opens again on what is really set.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setCustom(customOf(value));
  }

  const pick = (next: Rhythm | null) => {
    onPick(next);
    onClose();
  };
  const step = (by: number) => setCustom((c) => c && { ...c, every: Math.min(MAX_EVERY, Math.max(1, c.every + by)) });

  return (
    <Sheet open={open} onClose={onClose} title="Repeat" footer={custom && <Button label="Done" onPress={() => pick(custom)} />}>
      <View style={styles.options}>
        {allowNever && <Option label="Never" selected={!custom && value === null} onPress={() => pick(null)} />}
        {PRESETS.map((p) => (
          <Option
            key={p.unit}
            label={repeatLabel(p)}
            detail={repeatOn({ ...p, start })}
            selected={!custom && value?.unit === p.unit}
            onPress={() => pick(p)}
          />
        ))}
        <Option label="Custom" selected={custom !== null} onPress={() => setCustom((c) => c ?? { unit: "day", every: FIRST_GUESS.day })} />
      </View>
      {custom && (
        <View style={styles.custom}>
          <EveryStepper value={custom.every} label={repeatLabel(custom)} onStep={step} />
          <Segmented options={UNIT_OPTIONS} value={custom.unit} onChange={(unit) => setCustom({ unit, every: FIRST_GUESS[unit] })} />
          <NextDates repeat={{ ...custom, start }} />
        </View>
      )}
    </Sheet>
  );
}

function Option({ label, detail, selected, onPress }: { label: string; detail?: string; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      android_ripple={{ color: colors.track }}
      onPress={onPress}
      style={[styles.option, selected && { backgroundColor: colors.accentSoft }]}
    >
      <View style={styles.flex}>
        <Text style={[type.body, { color: colors.ink }, selected && strong]}>{label}</Text>
        {detail ? <Text style={[type.label, { color: colors.inkMuted }]}>{detail}</Text> : null}
      </View>
      {selected && <Icon name="check" color={colors.accent} size={20} />}
    </Pressable>
  );
}

function EveryStepper({ value, label, onStep }: { value: number; label: string; onStep: (by: number) => void }) {
  const colors = useColors();
  return (
    <View style={styles.every}>
      <Text style={[type.body, { color: colors.inkMuted }]}>Every</Text>
      <View style={[styles.stepper, { backgroundColor: colors.track }]}>
        <HoldButton icon="remove" label="Less" onStep={() => onStep(-1)} />
        <Text accessibilityLiveRegion="polite" accessibilityLabel={label} style={[type.title, tabular, { color: colors.ink }]}>
          {value}
        </Text>
        <HoldButton icon="add" label="More" onStep={() => onStep(1)} />
      </View>
    </View>
  );
}

/** One step a tap; held down, it keeps going. */
function HoldButton({ icon, label, onStep }: { icon: IconName; label: string; onStep: () => void }) {
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);
  return (
    <IconButton
      icon={icon}
      label={label}
      onPress={onStep}
      onLongPress={() => {
        clearInterval(timer.current);
        timer.current = setInterval(onStep, 70);
      }}
      onPressOut={() => clearInterval(timer.current)}
    />
  );
}

function NextDates({ repeat }: { repeat: Repeat }) {
  const colors = useColors();
  const first = nextAfter(repeat, repeat.start);
  const second = nextAfter(repeat, first);
  return (
    <View style={styles.next}>
      <Icon name="repeat" color={colors.accent} size={20} />
      <Text style={[type.body, styles.flex, { color: colors.ink }]}>
        After {shortDay(repeat.start)}: {shortDay(first)}, {shortDay(second)}, {shortDay(nextAfter(repeat, second))}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  options: { gap: spacing.xs },
  option: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  custom: { gap: spacing.md },
  every: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingLeft: spacing.md },
  stepper: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: radius.pill },
  next: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.md },
});
