import { format } from "date-fns";
import { useDeferredValue, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Button, Group, Segmented } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { Bone, RowsSkeleton, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { addDays, fromLocalDay, periodRange, today, type DayRange, type LocalDay, type Period } from "@/domain/dates";
import type { Transaction, TransactionType } from "@/domain/entities/transaction";
import { expenseByDay, totals } from "@/domain/summary";
import { useLedgerQuery, useSettled } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

import { ActiveFilters, FilterButton, FilterSection, FilterSheet, PeriodNav, toggleId, type ActiveFilter } from "../components/PeriodControls";
import { TransactionRow } from "../components/TransactionRow";
import { TransactionActionsSheet } from "../transaction-actions";

/** Rows drawn straight away; the rest follow at low priority. */
const FIRST_ROWS = 40;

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

/** Every transaction for a period, grouped by day. Search on top; filters live in a sheet. */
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
  const [acting, setActing] = useState<Transaction | null>(null);

  // Names and colors don't depend on the filters, so the filter sheet never blinks while results load.
  const refs = useLedgerQuery(async () => {
    const { accountService, categoryService } = container();
    const [accounts, categories] = await Promise.all([
      accountService.list({ includeArchived: true }),
      categoryService.list({ includeArchived: true }),
    ]);
    return { accounts: new Map(accounts.map((a) => [a.id, a])), categories: new Map(categories.map((c) => [c.id, c])) };
  }, "activity-refs").data;
  const query = useLedgerQuery(
    () => container().transactionService.list({ range, types: kind === "all" ? undefined : [kind], accountIds, categoryIds, search }),
    JSON.stringify([range, kind, accountIds, categoryIds, search]),
  );
  // Only data for the inputs on screen; undefined (skeletons) while a new period or filter loads.
  const settled = useSettled(query.key);
  const transactions = query.dataKey === query.key && settled ? query.data : undefined;
  const error = query.error;
  const ready = transactions !== undefined && refs !== undefined;
  // A year is hundreds of rows. Totals and the first rows show at once; the full list is built at
  // low priority and dropped if the person switches again first.
  const full = useDeferredValue(transactions);
  const listed = full === transactions ? transactions : transactions?.slice(0, FIRST_ROWS);

  const days: [LocalDay, Transaction[]][] = [];
  for (const t of listed ?? []) {
    const last = days.at(-1);
    if (last?.[0] === t.date) last[1].push(t);
    else days.push([t.date, [t]]);
  }
  // Day totals from every row, so a day cut off by FIRST_ROWS still shows its full total.
  const dayTotals = expenseByDay(transactions ?? []);
  const sums = totals(transactions ?? []);

  const clearFilters = () => {
    setKind("all");
    setCategoryIds([]);
    setAccountIds([]);
  };
  const active: ActiveFilter[] = [
    ...(kind === "all" ? [] : [{ key: "kind", label: TYPES.find((t) => t.value === kind)!.label, onRemove: () => setKind("all") }]),
    ...accountIds.map((id) => ({
      key: `a:${id}`,
      label: refs?.accounts.get(id)?.name ?? "Account",
      onRemove: () => setAccountIds(toggleId(accountIds, id)),
    })),
    ...categoryIds.map((id) => ({
      key: `c:${id}`,
      label: refs?.categories.get(id)?.name ?? "Category",
      onRemove: () => setCategoryIds(toggleId(categoryIds, id)),
    })),
  ];
  const narrowed = active.length > 0 || search.trim() !== "";

  return (
    <Screen title="Activity" showAdd>
      <View style={styles.controls}>
        <View style={styles.searchRow}>
          <View style={[styles.search, { backgroundColor: colors.track }]}>
            <Icon name="search" color={colors.inkMuted} size={20} />
            <TextInput
              accessibilityLabel="Search notes"
              placeholder="Search notes"
              placeholderTextColor={colors.inkMuted}
              value={search}
              onChangeText={setSearch}
              returnKeyType="search"
              selectionColor={colors.accent}
              cursorColor={colors.accent}
              style={[type.body, styles.searchInput, { color: colors.ink }]}
            />
            {search !== "" && (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => setSearch("")}>
                <Icon name="close" color={colors.inkMuted} size={18} />
              </Pressable>
            )}
          </View>
          <FilterButton count={active.length} onPress={() => setShowFilters(true)} />
        </View>
        <ActiveFilters filters={active} />

        <PeriodNav
          period={period}
          range={range}
          startDay={startDay}
          onChange={(p, r) => {
            setPeriod(p);
            setRange(r);
          }}
        />

        <View style={[styles.summary, { backgroundColor: colors.surface }]}>
          <View style={styles.flex}>
            <Text style={[type.label, { color: colors.inkMuted }]}>Spent</Text>
            {ready ? <Amount value={sums.expense} role="title" /> : <AmountBone />}
          </View>
          <View style={[styles.rule, { backgroundColor: colors.line }]} />
          <View style={styles.flex}>
            <Text style={[type.label, { color: colors.inkMuted }]}>Received</Text>
            {ready ? <Amount value={sums.income} role="title" kind={sums.income ? "income" : "plain"} /> : <AmountBone />}
          </View>
        </View>
      </View>

      {error && <EmptyState title="Couldn't load your activity" body={error} />}
      {!ready && !error && (
        <Skeleton label="Loading activity" immediate>
          <RowsSkeleton rows={4} />
          <RowsSkeleton rows={3} />
        </Skeleton>
      )}
      {ready && days.length === 0 && (
        <View>
          <EmptyState
            title={narrowed ? "Nothing matches" : "Nothing in this period"}
            body={narrowed ? "Try another period, or clear the search and filters." : "Transactions you add for these dates show up here."}
          />
          {narrowed && (
            <View style={styles.clear}>
              <Button
                label="Clear search and filters"
                variant="tonal"
                onPress={() => {
                  clearFilters();
                  setSearch("");
                }}
              />
            </View>
          )}
        </View>
      )}
      {ready &&
        days.map(([day, items]) => (
          <View key={day}>
            <View style={styles.dayHead}>
              <Text style={[type.label, styles.strong, { color: colors.ink }]}>{dayLabel(day, now)}</Text>
              {dayTotals.get(day) ? <Amount value={dayTotals.get(day)!} role="label" color={colors.inkMuted} /> : null}
            </View>
            <Group>
              {items.map((t) => (
                <TransactionRow
                  key={t.id}
                  transaction={t}
                  accounts={refs.accounts}
                  categories={refs.categories}
                  onLongPress={() => setActing(t)}
                />
              ))}
            </Group>
          </View>
        ))}

      <TransactionActionsSheet
        transaction={acting}
        title={acting ? dayLabel(acting.date, now) : ""}
        onClose={() => setActing(null)}
      />
      <FilterSheet
        open={showFilters}
        onClose={() => setShowFilters(false)}
        accounts={[...(refs?.accounts.values() ?? [])]}
        categories={[...(refs?.categories.values() ?? [])]}
        accountIds={accountIds}
        categoryIds={categoryIds}
        onAccountIds={setAccountIds}
        onCategoryIds={setCategoryIds}
        onClear={clearFilters}
      >
        <FilterSection title="Type">
          <Segmented options={TYPES} value={kind} onChange={setKind} />
        </FilterSection>
      </FilterSheet>
    </Screen>
  );
}

/** Where a total goes while it loads: same height as the amount, so nothing shifts. */
function AmountBone() {
  return (
    <Skeleton label="Loading total" immediate>
      <View style={styles.amountBone}>
        <Bone width="70%" height={18} />
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  amountBone: { height: 22, justifyContent: "center" },
  controls: { marginHorizontal: spacing.lg, marginBottom: spacing.lg, gap: spacing.md },
  searchRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  search: {
    flex: 1,
    minHeight: touchTarget,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  searchInput: { flex: 1, paddingVertical: 0, minHeight: touchTarget },
  summary: { flexDirection: "row", alignItems: "center", borderRadius: radius.xl, padding: spacing.lg, gap: spacing.lg },
  rule: { width: StyleSheet.hairlineWidth, alignSelf: "stretch" },
  flex: { flex: 1, gap: 2 },
  dayHead: { flexDirection: "row", justifyContent: "space-between", marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  strong: { fontWeight: "600" },
  clear: { marginHorizontal: spacing.lg, flexDirection: "row" },
});
