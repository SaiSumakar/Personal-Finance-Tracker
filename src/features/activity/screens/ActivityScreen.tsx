import { format } from "date-fns";
import { StyleSheet, Text, View } from "react-native";

import { Group } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { container } from "@/di/container";
import { addDays, fromLocalDay, today, type LocalDay } from "@/domain/dates";
import type { Transaction } from "@/domain/entities/transaction";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { spacing, type, useColors } from "@/theme";

import { TransactionRow } from "../components/TransactionRow";

// shortcut: newest 300 only; Phase 4 adds month paging, search and filters.
const LIMIT = 300;

function dayLabel(day: LocalDay, now: LocalDay): string {
  if (day === now) return "Today";
  if (day === addDays(now, -1)) return "Yesterday";
  return format(fromLocalDay(day), day.slice(0, 4) === now.slice(0, 4) ? "EEE, d MMM" : "EEE, d MMM yyyy");
}

export function ActivityScreen() {
  const colors = useColors();
  const { data, error } = useLedgerQuery(async () => {
    const { transactionService, accountService, categoryService } = container();
    const [transactions, accounts, categories] = await Promise.all([
      transactionService.list({ limit: LIMIT }),
      accountService.list({ includeArchived: true }),
      categoryService.list({ includeArchived: true }),
    ]);
    return {
      transactions,
      accounts: new Map(accounts.map((a) => [a.id, a])),
      categories: new Map(categories.map((c) => [c.id, c])),
    };
  }, "activity");

  const days: [LocalDay, Transaction[]][] = [];
  for (const t of data?.transactions ?? []) {
    const last = days.at(-1);
    if (last?.[0] === t.date) last[1].push(t);
    else days.push([t.date, [t]]);
  }
  const now = today();

  return (
    <Screen title="Activity" showAdd>
      {error && <EmptyState title="Couldn't load your activity" body={error} />}
      {data && days.length === 0 && (
        <EmptyState title="No transactions yet" body="Everything you add shows up here, grouped by day." />
      )}
      {data &&
        days.map(([day, items]) => (
          <View key={day}>
            <Text style={[type.label, styles.day, { color: colors.inkMuted }]}>{dayLabel(day, now)}</Text>
            <Group>
              {items.map((t) => (
                <TransactionRow key={t.id} transaction={t} accounts={data.accounts} categories={data.categories} />
              ))}
            </Group>
          </View>
        ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  day: { marginHorizontal: spacing.lg, marginBottom: spacing.sm },
});
