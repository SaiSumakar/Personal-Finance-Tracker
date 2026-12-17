import { format } from "date-fns";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Chip, Group, Segmented } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { container } from "@/di/container";
import { addDays, fromLocalDay, periodRange, today, type DayRange, type LocalDay, type Period } from "@/domain/dates";
import type { Transaction, TransactionType } from "@/domain/entities/transaction";
import { expenseByDay, totals } from "@/domain/summary";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

import { FilterPanel, FilterToggle, PeriodNav } from "../components/PeriodControls";
import { TransactionRow } from "../components/TransactionRow";
import { showTransactionActions } from "../transaction-actions";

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
  const clearFilters = () => {
    setKind("all");
    setSearch("");
    setCategoryIds([]);
    setAccountIds([]);
  };

  return (
    <Screen title="Activity" showAdd>
      <View style={styles.controls}>
        <PeriodNav
          period={period}
          range={range}
          startDay={startDay}
          onChange={(p, r) => {
            setPeriod(p);
            setRange(r);
          }}
        />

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
          <FilterToggle open={showFilters} count={categoryIds.length + accountIds.length} onPress={() => setShowFilters(!showFilters)} />
        </View>
        <Segmented options={TYPES} value={kind} onChange={setKind} />

        <FilterPanel
          open={showFilters}
          accounts={[...(data?.accounts.values() ?? [])]}
          categories={[...(data?.categories.values() ?? [])]}
          accountIds={accountIds}
          categoryIds={categoryIds}
          onAccountIds={setAccountIds}
          onCategoryIds={setCategoryIds}
        />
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
  summary: { flexDirection: "row", borderWidth: 1, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.lg },
  flex: { flex: 1, gap: 2 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  search: { flex: 1, minHeight: touchTarget, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  dayHead: { flexDirection: "row", justifyContent: "space-between", marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  clear: { marginHorizontal: spacing.lg, flexDirection: "row" },
});
