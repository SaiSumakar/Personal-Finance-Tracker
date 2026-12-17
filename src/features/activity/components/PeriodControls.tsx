import { format } from "date-fns";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Chip, Segmented } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { addDays, fromLocalDay, periodRange, shiftPeriod, today, type DayRange, type Period } from "@/domain/dates";
import type { Account } from "@/domain/entities/account";
import type { Category } from "@/domain/entities/category";
import { paletteColor, spacing, touchTarget, type, useColors } from "@/theme";

const PERIODS = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
] as const;

function periodLabel(period: Period, range: DayRange, startDay: number): string {
  const start = fromLocalDay(range.start);
  const last = fromLocalDay(addDays(range.end, -1));
  if (period === "year") return format(start, "yyyy");
  if (period === "month" && startDay === 1) return format(start, "MMMM yyyy");
  return `${format(start, "d MMM")} – ${format(last, "d MMM")}`;
}

type PeriodProps = {
  period: Period;
  range: DayRange;
  startDay: number;
  onChange: (period: Period, range: DayRange) => void;
};

/** Week / Month / Year, with arrows to step back and forward (never past today). */
export function PeriodNav({ period, range, startDay, onChange }: PeriodProps) {
  const colors = useColors();
  const canGoForward = range.end <= today();

  const arrow = (direction: -1 | 1) => {
    const disabled = direction > 0 && !canGoForward;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={direction < 0 ? "Previous period" : "Next period"}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => onChange(period, shiftPeriod(period, range, direction, startDay))}
        style={[styles.arrow, direction < 0 && styles.flip, { opacity: disabled ? 0.3 : 1 }]}
      >
        <Icon name="chevron" color={colors.ink} size={22} />
      </Pressable>
    );
  };

  return (
    <View style={styles.nav}>
      <Segmented options={PERIODS} value={period} onChange={(p) => onChange(p, periodRange(p, today(), startDay))} />
      <View style={styles.row}>
        {arrow(-1)}
        <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
          {periodLabel(period, range, startDay)}
        </Text>
        {arrow(1)}
      </View>
    </View>
  );
}

type FilterProps = {
  open: boolean;
  accounts: Account[];
  categories: Category[];
  accountIds: string[];
  categoryIds: string[];
  onAccountIds: (ids: string[]) => void;
  onCategoryIds: (ids: string[]) => void;
};

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** Account and category filters: chips when open, removable summary chips when closed. */
export function FilterPanel({ open, accounts, categories, accountIds, categoryIds, onAccountIds, onCategoryIds }: FilterProps) {
  const colors = useColors();
  const shownAccounts = accounts.filter((a) => !a.archivedAt || accountIds.includes(a.id));
  const shownCategories = categories.filter((c) => !c.archivedAt || categoryIds.includes(c.id));

  if (!open) {
    if (accountIds.length + categoryIds.length === 0) return null;
    return (
      <View style={styles.wrap}>
        {categoryIds.map((id) => (
          <Chip
            key={id}
            label={`${categories.find((c) => c.id === id)?.name ?? "Category"} ✕`}
            selected
            hint="Removes this filter"
            onPress={() => onCategoryIds(toggle(categoryIds, id))}
          />
        ))}
        {accountIds.map((id) => (
          <Chip
            key={id}
            label={`${accounts.find((a) => a.id === id)?.name ?? "Account"} ✕`}
            selected
            hint="Removes this filter"
            onPress={() => onAccountIds(toggle(accountIds, id))}
          />
        ))}
      </View>
    );
  }

  return (
    <View style={styles.panel}>
      <Text style={[type.label, { color: colors.inkMuted }]}>Accounts</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {shownAccounts.map((a) => (
          <Chip
            key={a.id}
            label={a.name}
            color={paletteColor(colors, a.colorIndex)}
            selected={accountIds.includes(a.id)}
            onPress={() => onAccountIds(toggle(accountIds, a.id))}
          />
        ))}
      </ScrollView>
      <Text style={[type.label, { color: colors.inkMuted }]}>Categories</Text>
      <View style={styles.wrap}>
        {shownCategories.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            color={paletteColor(colors, c.colorIndex)}
            selected={categoryIds.includes(c.id)}
            onPress={() => onCategoryIds(toggle(categoryIds, c.id))}
          />
        ))}
      </View>
    </View>
  );
}

/** "Filters (2)" / "Hide filters" toggle chip. */
export function FilterToggle({ open, count, onPress }: { open: boolean; count: number; onPress: () => void }) {
  return <Chip label={open ? "Hide filters" : `Filters${count ? ` (${count})` : ""}`} selected={open} onPress={onPress} />;
}

const styles = StyleSheet.create({
  nav: { gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  arrow: { width: touchTarget, height: touchTarget, alignItems: "center", justifyContent: "center" },
  flip: { transform: [{ scaleX: -1 }] },
  panel: { gap: spacing.sm },
  chips: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
