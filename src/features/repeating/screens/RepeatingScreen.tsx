import { router, Stack } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Button, Dot, Group, ListRow } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { HeaderAdd } from "@/components/HeaderAdd";
import { Icon } from "@/components/Icon";
import { RowsSkeleton, Skeleton } from "@/components/Skeleton";
import { container } from "@/di/container";
import { today as todayOf, type LocalDay } from "@/domain/dates";
import type { Category } from "@/domain/entities/category";
import type { TransactionType } from "@/domain/entities/transaction";
import { monthlyCost, repeatLabel } from "@/domain/repeating";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs } from "@/features/ledger/use-refs";
import { paletteColor, spacing, type, useColors } from "@/theme";

import { PaymentSheet, type RepeatingItem } from "../components/PaymentSheet";
import { dueText } from "../due-text";

const add = () => router.push("/repeating/new");

/** Everything that repeats, soonest first, and what it costs in a month. */
export function RepeatingScreen() {
  const colors = useColors();
  const { data, error } = useLedgerQuery(async () => {
    const today = todayOf();
    return { items: await container().repeatingService.listWithDue(), today };
  }, "repeating");
  const categories = useRefs().data?.categoryById;
  const [open, setOpen] = useState<RepeatingItem | null>(null);

  const active = data?.items.filter((i) => !i.payment.pausedAt) ?? [];
  const paused = data?.items.filter((i) => i.payment.pausedAt) ?? [];
  const cost = monthlyCost(active.map((i) => i.payment));
  const group = (title: string, items: RepeatingItem[]) =>
    data &&
    items.length > 0 && (
      <Group title={title}>
        {items.map((item) => (
          <Row key={item.payment.id} item={item} categories={categories} today={data.today} onPress={() => setOpen(item)} />
        ))}
      </Group>
    );
  const ofType = (kind: TransactionType) => active.filter((i) => i.payment.type === kind);

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body}>
      <Stack.Screen options={{ headerRight: () => <HeaderAdd label="Add a repeating payment" onPress={add} /> }} />
      {error && <EmptyState title="Couldn't load your repeating payments" body={error} />}
      {!data && !error && (
        <Skeleton label="Loading repeating payments">
          <RowsSkeleton rows={5} />
        </Skeleton>
      )}
      {data?.items.length === 0 && (
        <>
          <EmptyState title="Nothing repeats yet" body="Add rent, subscriptions or your salary once, and see here when each one is due." />
          <View style={styles.action}>
            <Button label="Add a repeating payment" icon="add" onPress={add} />
          </View>
        </>
      )}
      {cost > 0 && (
        <View style={styles.total}>
          <Text style={[type.label, { color: colors.inkMuted }]}>You pay about</Text>
          {/* Whole rupees: an average doesn't need paise. */}
          <Amount value={Math.round(cost / 100) * 100} role="balance" />
          <Text style={[type.label, { color: colors.inkMuted }]}>a month on average</Text>
        </View>
      )}
      {group("You pay", ofType("expense"))}
      {group("You receive", ofType("income"))}
      {group("Between accounts", ofType("transfer"))}
      {group("Paused", paused)}
      <PaymentSheet item={open} onClose={() => setOpen(null)} />
    </ScrollView>
  );
}

type RowProps = { item: RepeatingItem; categories?: Map<string, Category>; today: LocalDay; onPress: () => void };

function Row({ item: { payment, due }, categories, today, onPress }: RowProps) {
  const colors = useColors();
  const category = payment.categoryId ? categories?.get(payment.categoryId) : null;
  const isDue = !payment.pausedAt && due <= today;
  const text = dueText(due, today);
  const when = isDue ? `${text.charAt(0).toLowerCase()}${text.slice(1)}` : `next ${text}`;
  return (
    <ListRow
      title={payment.name}
      subtitle={payment.pausedAt ? repeatLabel(payment) : `${repeatLabel(payment)} · ${when}`}
      warning={isDue}
      left={payment.type === "transfer" ? <Icon name="transfer" color={colors.inkMuted} size={14} /> : <Dot color={paletteColor(colors, category?.colorIndex ?? 0)} />}
      right={<Amount value={payment.amount} kind={payment.type === "income" ? "income" : "plain"} />}
      chevron={false}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  body: { paddingVertical: spacing.lg },
  total: { marginHorizontal: spacing.lg, marginBottom: spacing.xl },
  action: { marginHorizontal: spacing.lg },
});
