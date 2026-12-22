import { useEffect, useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { LayoutAnimationConfig } from "react-native-reanimated";

import { Amount } from "@/components/Amount";
import { Button, Field, Group, Segmented, useInputColors } from "@/components/controls";
import { Reflow } from "@/components/motion";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { Bone, RowsSkeleton, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { dayLabel, today, type LocalDay } from "@/domain/dates";
import type { Transaction, TransactionType } from "@/domain/entities/transaction";
import { expenseByDay, totals } from "@/domain/summary";
import { useCurrentData, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs } from "@/features/ledger/use-refs";
import { radius, spacing, strong, touchTarget, type, useColors } from "@/theme";

import { ActiveFilters, FilterButton, FilterSheet, PeriodNav } from "../components/PeriodControls";
import { TransactionRow } from "../components/TransactionRow";
import type { ActivityLink } from "../open-activity";
import { TransactionActionsSheet } from "../transaction-actions";
import { usePeriodFilters } from "../use-period-filters";

/** Rows drawn at first. */
const FIRST_ROWS = 40;
/** Rows added each time the person scrolls near the end: few, because drawing many at once stutters. */
const MORE_ROWS = 15;
/** How long typing has to pause before the search runs. */
const SEARCH_WAIT_MS = 250;

const TYPES = [
  { value: "all", label: "All" },
  { value: "expense", label: "Spent" },
  { value: "income", label: "Received" },
  { value: "transfer", label: "Moved" },
] as const;

/** Every transaction for a period, grouped by day. Search on top; filters live in a sheet. */
export function ActivityScreen({ initial }: { initial?: Partial<ActivityLink> }) {
  const colors = useColors();
  const inputColors = useInputColors();
  const now = today();
  const filters = usePeriodFilters(initial);
  const { range, accountIds, categoryIds } = filters;
  const [kind, setKind] = useState<"all" | TransactionType>("all");
  const [search, setSearch] = useState("");
  // What the list is searched by: `search` once typing pauses. Clearing it needs no wait.
  const [searched, setSearched] = useState("");
  useEffect(() => {
    const text = search.trim();
    const timer = setTimeout(() => setSearched(text), text ? SEARCH_WAIT_MS : 0);
    return () => clearTimeout(timer);
  }, [search]);
  const [acting, setActing] = useState<Transaction | null>(null);

  const refs = useRefs().data;
  const query = useLedgerQuery(
    () => container().transactionService.list({ range, types: kind === "all" ? undefined : [kind], accountIds, categoryIds, search: searched }),
    JSON.stringify([range, kind, accountIds, categoryIds, searched]),
  );
  const current = useCurrentData(query);
  // Undefined (skeletons) while a new period, filter or search loads, and from the first letter typed until then.
  const transactions = search.trim() === searched ? current : undefined;
  const error = query.error;
  const ready = transactions !== undefined && refs !== undefined;
  // A year is hundreds of rows: only the first are drawn, and more as the person scrolls. Another
  // period, filter or search starts over; a saved or deleted entry doesn't.
  const [drawn, setDrawn] = useState({ key: query.dataKey, rows: FIRST_ROWS });
  const rows = drawn.key === query.dataKey ? drawn.rows : FIRST_ROWS;
  const listed = transactions?.slice(0, rows);
  const drawMore = () => {
    if (transactions && rows < transactions.length) setDrawn({ key: query.dataKey, rows: rows + MORE_ROWS });
  };

  const days: [LocalDay, Transaction[]][] = [];
  for (const t of listed ?? []) {
    const last = days.at(-1);
    if (last?.[0] === t.date) last[1].push(t);
    else days.push([t.date, [t]]);
  }
  // Day totals from every row, so a day only partly drawn still shows its full total.
  const dayTotals = expenseByDay(transactions ?? []);
  const sums = totals(transactions ?? []);

  const clearFilters = () => {
    setKind("all");
    filters.clear();
  };
  const active = [
    ...(kind === "all" ? [] : [{ key: "kind", label: TYPES.find((t) => t.value === kind)!.label, onRemove: () => setKind("all") }]),
    ...filters.chips(refs),
  ];
  const narrowed = active.length > 0 || searched !== "";

  return (
    <Screen title="Activity" showAdd onNearEnd={drawMore}>
      <View style={styles.controls}>
        <View style={styles.searchRow}>
          <View style={[styles.search, { backgroundColor: colors.track }]}>
            <Icon name="search" color={colors.inkMuted} size={20} />
            <TextInput
              accessibilityLabel="Search notes"
              placeholder="Search notes"
              {...inputColors}
              value={search}
              onChangeText={setSearch}
              returnKeyType="search"
              style={[type.body, styles.searchInput, { color: colors.ink }]}
            />
            {search !== "" && (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => setSearch("")}>
                <Icon name="close" color={colors.inkMuted} size={18} />
              </Pressable>
            )}
          </View>
          <FilterButton count={active.length} onPress={filters.openFilters} />
        </View>
        <ActiveFilters filters={active} />

        <PeriodNav {...filters.navProps} />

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
      {/* A deleted or restored row fades, and the rows below slide; a new period or search draws at once. */}
      {ready && (
        <LayoutAnimationConfig skipEntering skipExiting>
          {days.map(([day, items]) => (
            <Reflow key={day}>
              <View style={styles.dayHead}>
                <Text style={[type.label, strong, { color: colors.ink }]}>{dayLabel(day, now)}</Text>
                {dayTotals.get(day) ? <Amount value={dayTotals.get(day)!} role="label" color={colors.inkMuted} /> : null}
              </View>
              <Group>
                {items.map((t) => (
                  <Row key={t.id} transaction={t} accounts={refs.accountById} categories={refs.categoryById} onLongPress={setActing} />
                ))}
              </Group>
            </Reflow>
          ))}
        </LayoutAnimationConfig>
      )}

      <TransactionActionsSheet
        transaction={acting}
        title={acting ? dayLabel(acting.date, now) : ""}
        onClose={() => setActing(null)}
      />
      <FilterSheet
        {...filters.sheetProps}
        accounts={refs?.accounts ?? []}
        categories={refs?.categories ?? []}
        onClear={clearFilters}
      >
        <Field label="Type">
          <Segmented options={TYPES} value={kind} onChange={setKind} />
        </Field>
      </FilterSheet>
    </Screen>
  );
}

/**
 * Its own component so rows already drawn aren't drawn again when more are added. Props are named
 * one by one: React Compiler compares each, but a whole `props` object is new every time.
 */
function Row({ transaction, accounts, categories, onLongPress }: ComponentProps<typeof TransactionRow>) {
  return (
    <Reflow>
      <TransactionRow transaction={transaction} accounts={accounts} categories={categories} onLongPress={onLongPress} />
    </Reflow>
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
  clear: { marginHorizontal: spacing.lg, flexDirection: "row" },
});
