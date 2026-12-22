import { format } from "date-fns";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button, Chip, Field, Segmented, Stepper } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { addDays, fromLocalDay, periodRange, shiftPeriod, today, type DayRange, type Period } from "@/domain/dates";
import type { Account } from "@/domain/entities/account";
import type { Category } from "@/domain/entities/category";
import { withoutArchived } from "@/features/ledger/use-refs";
import { PERIOD_OPTIONS } from "@/features/shared/options";
import { paletteColor, radius, spacing, strong, touchTarget, type, useColors } from "@/theme";

export function periodLabel(period: Period, range: DayRange, startDay: number): string {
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
  /** Sits beside the Week / Month / Year tabs, e.g. the filter button. */
  aside?: ReactNode;
};

/** Week / Month / Year pills, then the period with arrows to step back and forward (never past today). */
export function PeriodNav({ period, range, startDay, onChange, aside }: PeriodProps) {
  return (
    <View style={styles.nav}>
      <View style={styles.tabsRow}>
        <View style={styles.flex}>
          <Segmented options={PERIOD_OPTIONS} value={period} onChange={(p) => onChange(p, periodRange(p, today(), startDay))} />
        </View>
        {aside}
      </View>
      <Stepper
        title={periodLabel(period, range, startDay)}
        onPrev={() => onChange(period, shiftPeriod(period, range, -1, startDay))}
        onNext={() => onChange(period, shiftPeriod(period, range, 1, startDay))}
        canNext={range.end <= today()}
        prevLabel="Previous period"
        nextLabel="Next period"
      />
    </View>
  );
}

/** Round filter button; a small count shows how many filters are on. */
export function FilterButton({ count, onPress }: { count: number; onPress: () => void }) {
  const colors = useColors();
  const on = count > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={on ? `Filters, ${count} on` : "Filters"}
      onPress={onPress}
      android_ripple={{ color: colors.track, borderless: true, radius: touchTarget / 2 }}
      style={[styles.filterButton, { backgroundColor: on ? colors.accentSoft : colors.track }]}
    >
      <Icon name="filter" color={on ? colors.accent : colors.ink} size={22} />
      {on && (
        <View style={[styles.badge, { backgroundColor: colors.accent }]}>
          <Text style={[styles.badgeText, { color: colors.onAccent }]}>{count}</Text>
        </View>
      )}
    </Pressable>
  );
}

export type ActiveFilter = { key: string; label: string; onRemove: () => void };

/** The filters that are on, each removable with one tap. Nothing when none are on. */
export function ActiveFilters({ filters }: { filters: ActiveFilter[] }) {
  if (filters.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {filters.map((f) => (
        <Chip key={f.key} label={f.label} selected icon="close" hint="Removes this filter" onPress={f.onRemove} />
      ))}
    </ScrollView>
  );
}

export const toggleId = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

type FilterSheetProps = {
  open: boolean;
  onClose: () => void;
  accounts: Account[];
  categories: Category[];
  accountIds: string[];
  categoryIds: string[];
  onAccountIds: (ids: string[]) => void;
  onCategoryIds: (ids: string[]) => void;
  onClear: () => void;
  /** Extra sections above accounts, e.g. the transaction type. */
  children?: ReactNode;
};

/** Filters in a sheet; they apply as you tap, Done closes. */
export function FilterSheet({
  open,
  onClose,
  accounts,
  categories,
  accountIds,
  categoryIds,
  onAccountIds,
  onCategoryIds,
  onClear,
  children,
}: FilterSheetProps) {
  const colors = useColors();
  const shownAccounts = withoutArchived(accounts, accountIds);
  const shownCategories = withoutArchived(categories, categoryIds);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filters"
      heightFraction={0.75}
      headerRight={
        <Pressable accessibilityRole="button" onPress={onClear} hitSlop={8} style={styles.clear}>
          <Text style={[type.label, strong, { color: colors.accent }]}>Clear all</Text>
        </Pressable>
      }
      footer={<Button label="Done" onPress={onClose} />}
    >
      {children}
      <Field label="Accounts">
        <View style={styles.wrap}>
          {shownAccounts.map((a) => (
            <Chip
              key={a.id}
              label={a.name}
              color={paletteColor(colors, a.colorIndex)}
              selected={accountIds.includes(a.id)}
              onPress={() => onAccountIds(toggleId(accountIds, a.id))}
            />
          ))}
        </View>
      </Field>
      {(["expense", "income"] as const).map((kind) => {
        const ofKind = shownCategories.filter((c) => c.kind === kind);
        if (ofKind.length === 0) return null;
        return (
          <Field key={kind} label={kind === "expense" ? "Spending categories" : "Income categories"}>
            <View style={styles.wrap}>
              {ofKind.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  color={paletteColor(colors, c.colorIndex)}
                  selected={categoryIds.includes(c.id)}
                  onPress={() => onCategoryIds(toggleId(categoryIds, c.id))}
                />
              ))}
            </View>
          </Field>
        );
      })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  nav: { gap: spacing.xs },
  tabsRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  filterButton: { width: touchTarget, height: touchTarget, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: "700" },
  chips: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  clear: { minHeight: touchTarget, justifyContent: "center", paddingHorizontal: spacing.sm },
});
