import { format } from "date-fns";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button, Chip, IconButton, Segmented } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { addDays, fromLocalDay, periodRange, shiftPeriod, today, type DayRange, type Period } from "@/domain/dates";
import type { Account } from "@/domain/entities/account";
import type { Category } from "@/domain/entities/category";
import { paletteColor, radius, spacing, touchTarget, type, useColors } from "@/theme";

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
  /** Sits beside the Week / Month / Year tabs, e.g. the filter button. */
  aside?: ReactNode;
};

/** Week / Month / Year pills, then the period with arrows to step back and forward (never past today). */
export function PeriodNav({ period, range, startDay, onChange, aside }: PeriodProps) {
  const colors = useColors();
  const canGoForward = range.end <= today();

  return (
    <View style={styles.nav}>
      <View style={styles.tabsRow}>
        <View style={styles.flex}>
          <Segmented options={PERIODS} value={period} onChange={(p) => onChange(p, periodRange(p, today(), startDay))} />
        </View>
        {aside}
      </View>
      <View style={styles.row}>
        <View style={styles.flip}>
          <IconButton
            icon="chevron"
            label="Previous period"
            color={colors.ink}
            onPress={() => onChange(period, shiftPeriod(period, range, -1, startDay))}
          />
        </View>
        <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
          {periodLabel(period, range, startDay)}
        </Text>
        <View style={{ opacity: canGoForward ? 1 : 0.3 }} pointerEvents={canGoForward ? "auto" : "none"}>
          <IconButton
            icon="chevron"
            label="Next period"
            color={colors.ink}
            onPress={() => onChange(period, shiftPeriod(period, range, 1, startDay))}
          />
        </View>
      </View>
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
  const shownAccounts = accounts.filter((a) => !a.archivedAt || accountIds.includes(a.id));
  const shownCategories = categories.filter((c) => !c.archivedAt || categoryIds.includes(c.id));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filters"
      heightFraction={0.75}
      headerRight={
        <Pressable accessibilityRole="button" onPress={onClear} hitSlop={8} style={styles.clear}>
          <Text style={[type.label, styles.strong, { color: colors.accent }]}>Clear all</Text>
        </Pressable>
      }
      footer={<Button label="Done" onPress={onClose} />}
    >
      {children}
      <FilterSection title="Accounts">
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
      </FilterSection>
      {(["expense", "income"] as const).map((kind) => {
        const ofKind = shownCategories.filter((c) => c.kind === kind);
        if (ofKind.length === 0) return null;
        return (
          <FilterSection key={kind} title={kind === "expense" ? "Spending categories" : "Income categories"}>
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
          </FilterSection>
        );
      })}
    </Sheet>
  );
}

/** One titled block inside the filter sheet. */
export function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      <Text style={[type.label, { color: colors.inkMuted }]}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  nav: { gap: spacing.xs },
  tabsRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  flip: { transform: [{ scaleX: -1 }] },
  filterButton: { width: touchTarget, height: touchTarget, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: "700" },
  chips: { gap: spacing.sm },
  section: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  clear: { minHeight: touchTarget, justifyContent: "center", paddingHorizontal: spacing.sm },
  strong: { fontWeight: "600" },
});
