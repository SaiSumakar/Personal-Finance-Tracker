import { format } from "date-fns";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useMoney } from "@/components/Amount";
import { Button } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { container } from "@/di/container";
import { UNRECORDED_ID } from "@/domain/catch-up";
import { fromLocalDay, today as todayOf, type LocalDay } from "@/domain/dates";
import type { Transaction } from "@/domain/entities/transaction";
import { rankCategories, type HistoryItem } from "@/domain/quick-entry";
import { deleteWithUndo } from "@/features/activity/transaction-actions";
import { notifyError, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs } from "@/features/ledger/use-refs";
import { FormSkeleton } from "@/features/shared/form";
import { spacing, type, useColors } from "@/theme";

import { Composer } from "../components/Composer";
import { DateChip } from "../components/DateChip";
import { FooterScreen } from "../components/FooterScreen";
import { confirmTaken } from "../confirm-taken";

type Refs = NonNullable<ReturnType<typeof useRefs>["data"]>;

/** "What was this ₹1,200?": turn unrecorded money into real expenses, all at once or bit by bit. */
export function UnrecordedScreen({ id }: { id: string }) {
  const refs = useRefs().data;
  const { data, error } = useLedgerQuery(async () => {
    const { transactionService } = container();
    const today = todayOf();
    const [unrecorded, history] = await Promise.all([transactionService.unrecorded(), transactionService.history(today)]);
    return { entry: unrecorded.find((t) => t.id === id) ?? null, history, today };
  }, `unrecorded:${id}`);

  if (data?.entry && refs) return <SortOut entry={data.entry} history={data.history} today={data.today} refs={refs} />;
  if (!error && (!data || !refs)) return <FormSkeleton />;
  return (
    <FooterScreen footer={<Button label="Done" onPress={router.back} />}>
      <EmptyState title={error ? "Couldn't load this" : "All sorted out"} body={error ?? "Nothing is left unrecorded here."} />
    </FooterScreen>
  );
}

function SortOut({ entry, history, today, refs }: { entry: Transaction; history: HistoryItem[]; today: LocalDay; refs: Refs }) {
  const colors = useColors();
  const money = useMoney();
  const [date, setDate] = useState(entry.date);
  const busy = useRef(false);

  const usable = refs.categories.filter((c) => c.kind === "expense" && !c.archivedAt && c.id !== UNRECORDED_ID);
  const ranked = rankCategories(usable.map((c) => c.id), history, new Date(), today).map((id) => refs.categoryById.get(id)!);

  const take = (item: { amount: number; categoryId: string; note: string | null }) => {
    if (busy.current) return;
    busy.current = true;
    container()
      .transactionService.takeFromUnrecorded([entry.id], { type: "expense", accountId: entry.accountId, date, ...item })
      .then((taken) => {
        confirmTaken(taken, refs.categoryById.get(item.categoryId)?.name ?? "");
        if (taken.left === 0) router.back();
      })
      .catch(notifyError)
      .finally(() => {
        busy.current = false;
      });
  };

  return (
    <FooterScreen>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
          What was this {money(entry.amount)}?
        </Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>
          It left {refs.accountById.get(entry.accountId)?.name ?? "your account"} by {format(fromLocalDay(entry.date), "d MMM")}. Add only what you
          remember; the rest stays here.
        </Text>
      </View>
      <Composer
        categories={ranked}
        hint="Pick a category to save it."
        max={{ amount: entry.amount, label: "All of it", error: `Only ${money(entry.amount)} is left here.` }}
        onAdd={take}
      >
        <DateChip date={date} max={entry.date} today={today} onChange={setDate} />
      </Composer>
      <View style={styles.delete}>
        <Button
          label="Delete"
          icon="delete"
          variant="danger"
          onPress={() => void deleteWithUndo(entry.id).then(() => router.back()).catch(notifyError)}
        />
      </View>
    </FooterScreen>
  );
}

const styles = StyleSheet.create({
  head: { marginHorizontal: spacing.lg, marginBottom: spacing.lg, gap: spacing.xs },
  delete: { marginHorizontal: spacing.lg, flexDirection: "row" },
});
