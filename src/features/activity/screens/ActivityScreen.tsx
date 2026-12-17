import { format } from "date-fns";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Chip, Group, Segmented } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { container } from "@/di/container";
import { addDays, fromLocalDay, periodRange, shiftPeriod, today, type DayRange, type LocalDay, type Period } from "@/domain/dates";
import type { Transaction, TransactionType } from "@/domain/entities/transaction";
import { expenseByDay, totals } from "@/domain/summary";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { paletteColor, radius, spacing, touchTarget, type, useColors } from "@/theme";

import { TransactionRow } from "../components/TransactionRow";
import { showTransactionActions } from "../transaction-actions";

const PERIODS = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
] as const;

const TYPES = [
  { value: "all", label: "All" },
  { value: "expense", label: "Spent" },
  { value: "income", label: "Received" },
  { value: "transfer", label: "Moved" },
] as const;

function dayLabel(day: LocalDay, now: LocalDay): string {
  if (day === now) return "Today";
  if (day === addDays(now, -1)) return "Yesterday";
  return format(fromLocalDay(day), day.slice(0, 4) === now.slice(0, 4) ? "EEE, d MMM" : "EEE, d MMM yyyy");
}

function periodLabel(period: Period, range: DayRange, startDay: number): string {
  const start = fromLocalDay(range.start);
  const last = fromLocalDay(addDays(range.end, -1));
  if (period === "year") return format(start, "yyyy");
  if (period === "month" && startDay === 1) return format(start, "MMMM yyyy");
  return `${format(start, "d MMM")} – ${format(last, "d MMM")}`;
}

type Props = { initialPeriod?: Period; initialCategoryId?: string };

/** Every transaction for a period, grouped by day, with search and filters. */
export function ActivityScreen({ initialPeriod = "month", initialCategoryId }: Props) {
  const colors = useColors();
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const now = today();

  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [range, setRange] = useState<DayRange>(() => periodRange(initialPeriod, now, startDay));
  const [kind, setKind] = useState<"all" | TransactionType>("all");
  const [search, setSearch] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>(initialCategoryId ? [initialCategoryId] : []);
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  const changePeriod = (next: Period) => {
    setPeriod(next);
    setRange(periodRange(next, now, startDay));
  };

  const { data, error } = useLedgerQuery(async () => {
    const { transactionService, accountService, categoryService } = container();
    const [transactions, accounts, categories] = await Promise.all([
      transactionService.list({
        range,
        types: kind === "all" ? undefined : [kind],
        accountIds,
        categoryIds,
        search,
      }),
      accountService.list({ includeArchived: true }),
      categoryService.list({ includeArchived: true }),
    ]);
    return {
      transactions,
      accounts: new Map(accounts.map((a) => [a.id, a])),
      categories: new Map(categories.map((c) => [c.id, c])),
    };
  }, JSON.stringify([range, kind, accountIds, categoryIds, search]));

  const days: [LocalDay, Transaction[]][] = [];
  for (const t of data?.transactions ?? []) {
    const last = days.at(-1);
    if (last?.[0] === t.date) last[1].push(t);
    else days.push([t.date, [t]]);
  }
  const dayTotals = expenseByDay(data?.transactions ?? []);
  const sums = totals(data?.transactions ?? []);
  const filtered = kind !== "all" || search.trim() !== "" || categoryIds.length > 0 || accountIds.length > 0;
  const canGoForward = range.end <= now;

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const clearFilters = () => {
    setKind("all");
    setSearch("");
    setCategoryIds([]);
    setAccountIds([]);
  };

  const arrow = (direction: -1 | 1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={direction < 0 ? "Previous period" : "Next period"}
      accessibilityState={{ disabled: direction > 0 && !canGoForward }}
      disabled={direction > 0 && !canGoForward}
      onPress={() => setRange(shiftPeriod(period, range, direction, startDay))}
      style={[styles.arrow, { opacity: direction > 0 && !canGoForward ? 0.3 : 1 }]}
    >
      <Icon name="chevron" color={colors.ink} size={22} />
    </Pressable>
  );

  const categories = [...(data?.categories.values() ?? [])].filter((c) => !c.archivedAt || categoryIds.includes(c.id));
  const accounts = [...(data?.accounts.values() ?? [])].filter((a) => !a.archivedAt || accountIds.includes(a.id));

  return (
    <Screen title="Activity" showAdd>
      <View style={styles.controls}>
        <Segmented options={PERIODS} value={period} onChange={changePeriod} />
        <View style={styles.periodRow}>
          <View style={styles.flip}>{arrow(-1)}</View>
          <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
            {periodLabel(period, range, startDay)}
          </Text>
          {arrow(1)}
        </View>

        <View style={[styles.summary, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <View style={styles.flex}>
            <Text style={[type.label, { color: colors.inkMuted }]}>Spent</Text>
            <Amount value={sums.expense} role="title" />
          </View>
          <View style={styles.flex}>
            <Text style={[type.label, { color: colors.inkMuted }]}>Received</Text>
            <Amount value={sums.income} role="title" kind={sums.income ? "income" : "plain"} />
          </View>
        </View>

        <View style={styles.searchRow}>
          <TextInput
            accessibilityLabel="Search notes"
            placeholder="Search notes"
            placeholderTextColor={colors.inkMuted}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            style={[type.body, styles.search, { color: colors.ink, backgroundColor: colors.surface, borderColor: colors.line }]}
          />
          <Chip
            label={showFilters ? "Hide filters" : `Filters${categoryIds.length + accountIds.length ? ` (${categoryIds.length + accountIds.length})` : ""}`}
            selected={showFilters}
            onPress={() => setShowFilters(!showFilters)}
          />
        </View>
        <Segmented options={TYPES} value={kind} onChange={setKind} />

        {showFilters && (
          <View style={styles.panel}>
            <Text style={[type.label, { color: colors.inkMuted }]}>Accounts</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {accounts.map((a) => (
                <Chip
                  key={a.id}
                  label={a.name}
                  color={paletteColor(colors, a.colorIndex)}
                  selected={accountIds.includes(a.id)}
                  onPress={() => setAccountIds(toggle(accountIds, a.id))}
                />
              ))}
            </ScrollView>
            <Text style={[type.label, { color: colors.inkMuted }]}>Categories</Text>
            <View style={styles.wrap}>
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  color={paletteColor(colors, c.colorIndex)}
                  selected={categoryIds.includes(c.id)}
                  onPress={() => setCategoryIds(toggle(categoryIds, c.id))}
                />
              ))}
            </View>
          </View>
        )}

        {!showFilters && categoryIds.length + accountIds.length > 0 && (
          <View style={styles.wrap}>
            {categoryIds.map((id) => (
              <Chip key={id} label={`${data?.categories.get(id)?.name ?? "Category"} ✕`} selected onPress={() => setCategoryIds(toggle(categoryIds, id))} />
            ))}
            {accountIds.map((id) => (
              <Chip key={id} label={`${data?.accounts.get(id)?.name ?? "Account"} ✕`} selected onPress={() => setAccountIds(toggle(accountIds, id))} />
            ))}
          </View>
        )}
      </View>

      {error && <EmptyState title="Couldn't load your activity" body={error} />}
      {data && days.length === 0 && (
        <View>
          <EmptyState
            title={filtered ? "No transactions match these filters" : "Nothing in this period"}
            body={filtered ? "Try another period or clear the filters." : "Transactions you add for these dates show up here."}
          />
          {filtered && (
            <View style={styles.clear}>
              <Chip label="Clear filters" onPress={clearFilters} />
            </View>
          )}
        </View>
      )}
      {data &&
        days.map(([day, items]) => (
          <View key={day}>
            <View style={styles.dayHead}>
              <Text style={[type.label, { color: colors.inkMuted }]}>{dayLabel(day, now)}</Text>
              {dayTotals.get(day) ? <Amount value={dayTotals.get(day)!} role="label" color={colors.inkMuted} /> : null}
            </View>
            <Group>
              {items.map((t) => (
                <TransactionRow
                  key={t.id}
                  transaction={t}
                  accounts={data.accounts}
                  categories={data.categories}
                  onLongPress={() => showTransactionActions(t)}
                />
              ))}
            </Group>
          </View>
        ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  controls: { marginHorizontal: spacing.lg, marginBottom: spacing.lg, gap: spacing.md },
  periodRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  arrow: { width: touchTarget, height: touchTarget, alignItems: "center", justifyContent: "center" },
  flip: { transform: [{ scaleX: -1 }] },
  summary: { flexDirection: "row", borderWidth: 1, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.lg },
  flex: { flex: 1, gap: 2 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  search: { flex: 1, minHeight: touchTarget, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  panel: { gap: spacing.sm },
  chips: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  dayHead: { flexDirection: "row", justifyContent: "space-between", marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  clear: { marginHorizontal: spacing.lg, flexDirection: "row" },
});
