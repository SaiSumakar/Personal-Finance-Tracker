import { format } from "date-fns";
import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { Settled } from "@/application/repeating.service";
import { Amount, useMoney } from "@/components/Amount";
import { Button, Card } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { container } from "@/di/container";
import { daysBetween, fromLocalDay, type LocalDay } from "@/domain/dates";
import type { Due } from "@/domain/repeating";
import { confirmSettled, paidLabel } from "@/features/repeating/actions";
import { notifyError } from "@/features/ledger/ledger.store";
import { radius, spacing, tabular, type, useColors } from "@/theme";

/** Shown before "All"; payments that are due always show. */
const MAX_ROWS = 4;

function when({ due, more }: Due, today: LocalDay): string {
  const days = daysBetween(today, due);
  if (days < 0) return `Was due ${format(fromLocalDay(due), "d MMM")}${more > 0 ? `, and ${more} more` : ""}`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `In ${days} days`;
}

/** Repeating payments due in the next 30 days. Paid or Skip settles one that is due; a tap on a row changes the details first. */
export function ComingUpCard({ items, toPay, today }: { items: Due[]; toPay: number; today: LocalDay }) {
  const colors = useColors();
  const money = useMoney();
  // One settle at a time, until the list has caught up: a double tap can't settle the next date too.
  const busy = useRef(false);
  useEffect(() => {
    busy.current = false;
  }, [items]);

  if (items.length === 0) return null;
  const settle = (action: () => Promise<Settled>) => {
    if (busy.current) return;
    busy.current = true;
    action()
      .then(confirmSettled)
      .catch((e) => {
        busy.current = false;
        notifyError(e);
      });
  };
  const dueCount = items.filter((i) => i.due <= today).length;
  const shown = items.slice(0, Math.max(MAX_ROWS, dueCount));

  return (
    <Card title="Coming up" action={<AllLink />}>
      {toPay > 0 && <Text style={[type.label, styles.total, { color: colors.inkMuted }]}>{money(toPay)} to pay in the next 30 days</Text>}
      <View style={styles.list}>
        {shown.map((item) => {
          const { payment, due } = item;
          const { repeatingService } = container();
          return (
            <View key={payment.id} style={styles.item}>
              <Row item={item} today={today} />
              {due <= today && (
                <View style={styles.actions}>
                  <View style={styles.flex}>
                    <Button
                      label={paidLabel(payment.type)}
                      icon="check"
                      variant="tonal"
                      onPress={() => settle(() => repeatingService.pay(payment.id, due, { date: today }))}
                    />
                  </View>
                  <View style={styles.flex}>
                    <Button label="Skip" variant="outline" onPress={() => settle(() => repeatingService.skip(payment.id, due))} />
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

function Row({ item, today }: { item: Due; today: LocalDay }) {
  const colors = useColors();
  const { payment, due } = item;
  const date = fromLocalDay(due);
  const isDue = due <= today;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens it to change the amount, account or date"
      onPress={() => router.push({ pathname: "/pay", params: { id: payment.id, due } })}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.tile, { backgroundColor: isDue ? `${colors.warning}24` : colors.track }]}>
        <Text style={[type.title, tabular, { color: isDue ? colors.warning : colors.ink }]}>{format(date, "d")}</Text>
        <Text style={[styles.month, { color: isDue ? colors.warning : colors.inkMuted }]}>{format(date, "MMM").toUpperCase()}</Text>
      </View>
      <View style={styles.text}>
        <Text numberOfLines={1} style={[type.body, styles.name, { color: colors.ink }]}>
          {payment.name}
        </Text>
        <Text style={[type.label, { color: isDue ? colors.warning : colors.inkMuted }]}>{when(item, today)}</Text>
      </View>
      <Amount value={payment.amount} kind={payment.type === "income" ? "income" : "plain"} />
    </Pressable>
  );
}

function AllLink() {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel="All repeating payments" hitSlop={12} onPress={() => router.push("/repeating")} style={styles.link}>
      <Text style={[type.label, { color: colors.accent }]}>All</Text>
      <Icon name="chevron" color={colors.accent} size={16} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  total: { marginTop: -spacing.md },
  list: { gap: spacing.lg },
  item: { gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  pressed: { opacity: 0.6 },
  tile: { width: 48, minHeight: 52, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  month: { fontSize: 10, lineHeight: 12, fontWeight: "700", letterSpacing: 0.6 },
  text: { flex: 1, gap: 2 },
  name: { fontWeight: "500" },
  actions: { flexDirection: "row", gap: spacing.sm },
  link: { flexDirection: "row", alignItems: "center", gap: 2 },
});
