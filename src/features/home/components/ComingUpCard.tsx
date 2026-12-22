import { format } from "date-fns";
import { router } from "expo-router";
import { useEffect, useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { Settled } from "@/application/repeating.service";
import { useMoney } from "@/components/Amount";
import { Button, Card, TextButton } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { container } from "@/di/container";
import { daysBetween, fromLocalDay, type LocalDay } from "@/domain/dates";
import type { Due } from "@/domain/repeating";
import { confirmSettled, paidLabel, pay } from "@/features/repeating/actions";
import { notifyError } from "@/features/ledger/ledger.store";
import { radius, spacing, tabular, type, useColors } from "@/theme";

/** Shown before "All"; payments that are due always show. */
const MAX_ROWS = 4;

/** The tile already says the date. */
function when({ due, more }: Due, today: LocalDay): string {
  const days = daysBetween(today, due);
  if (more > 0) return `${more + 1} due`;
  if (days < 0) return "Late";
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

type Props = { items: Due[]; toPay: number; late: number; today: LocalDay; /** Suggestions, at the foot of the card. */ children?: ReactNode };

/** Repeating payments due in the next 30 days. Paid or Skip settles one that is due; a tap on a row changes the details first. */
export function ComingUpCard({ items, toPay, late, today, children }: Props) {
  const colors = useColors();
  const money = useMoney();
  // One settle at a time, until the list has caught up: a double tap can't settle the next date too.
  const busy = useRef(false);
  useEffect(() => {
    busy.current = false;
  }, [items]);

  if (items.length === 0 && !children) return null;
  const settle = (action: () => Promise<Settled | null>) => {
    if (busy.current) return;
    busy.current = true;
    action()
      .then((settled) => {
        if (settled) confirmSettled(settled);
        else busy.current = false;
      })
      .catch((e) => {
        busy.current = false;
        notifyError(e);
      });
  };
  const { repeatingService } = container();
  const dueCount = items.filter((i) => i.due <= today).length;
  const now = items.slice(0, dueCount);
  const later = items.slice(dueCount, Math.max(MAX_ROWS, dueCount));
  const total = [late > 0 && `${money(late)} late`, toPay > 0 && `${money(toPay)} in the next 30 days`].filter(Boolean).join(" · ");
  const divider = <View style={[styles.divider, { backgroundColor: colors.line }]} />;

  return (
    <Card title="Coming up" action={<AllLink />}>
      {total && <Text style={[type.label, styles.total, { color: colors.inkMuted }]}>{total}</Text>}
      {now.length > 0 && (
        <View style={styles.list}>
          {now.map((item) => {
            const { payment, due } = item;
            const label = paidLabel(payment.type);
            return (
              <View key={payment.id} style={styles.row}>
                <Row item={item} today={today} />
                <TextButton label="Skip" accessibilityLabel={`Skip ${payment.name}`} onPress={() => settle(() => repeatingService.skip(payment.id, due))} />
                <Button
                  label={label}
                  accessibilityLabel={`${label}, ${payment.name}`}
                  variant="tonal"
                  small
                  onPress={() => settle(() => pay(payment, due))}
                />
              </View>
            );
          })}
        </View>
      )}
      {now.length > 0 && later.length > 0 && divider}
      {later.length > 0 && (
        <View style={styles.list}>
          {later.map((item) => (
            <View key={item.payment.id} style={styles.row}>
              <Row item={item} today={today} />
            </View>
          ))}
        </View>
      )}
      {items.length > 0 && children && divider}
      {children}
    </Card>
  );
}

function Row({ item, today }: { item: Due; today: LocalDay }) {
  const colors = useColors();
  const money = useMoney();
  const { payment, due } = item;
  const date = fromLocalDay(due);
  const isDue = due <= today;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens it to change the amount, account or date"
      onPress={() => router.push({ pathname: "/pay", params: { id: payment.id, due } })}
      style={({ pressed }) => [styles.details, pressed && styles.pressed]}
    >
      <View style={[styles.tile, { backgroundColor: isDue ? `${colors.warning}24` : colors.track }]}>
        <Text style={[type.title, tabular, { color: isDue ? colors.warning : colors.ink }]}>{format(date, "d")}</Text>
        <Text style={[styles.month, { color: isDue ? colors.warning : colors.inkMuted }]}>{format(date, "MMM").toUpperCase()}</Text>
      </View>
      <View style={styles.text}>
        <Text numberOfLines={1} style={[type.body, styles.name, { color: colors.ink }]}>
          {payment.name}
        </Text>
        {/* Two whole pieces: beside Skip and Paid there may not be room for both, and "3 due" must not split. */}
        <View style={styles.meta}>
          <Text numberOfLines={1} style={[type.label, tabular, { color: payment.type === "income" ? colors.income : colors.inkMuted }]}>
            {payment.type === "income" ? "+" : ""}
            {money(payment.amount)}
          </Text>
          <Text numberOfLines={1} style={[type.label, tabular, { color: isDue ? colors.warning : colors.inkMuted }]}>
            {when(item, today)}
          </Text>
        </View>
      </View>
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
  total: { marginTop: -spacing.md },
  list: { gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center" },
  details: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md },
  pressed: { opacity: 0.6 },
  tile: { width: 48, minHeight: 52, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  month: { fontSize: 10, lineHeight: 12, fontWeight: "700", letterSpacing: 0.6 },
  text: { flex: 1, gap: 2 },
  meta: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.sm },
  name: { fontWeight: "500" },
  divider: { height: StyleSheet.hairlineWidth },
  link: { flexDirection: "row", alignItems: "center", gap: 2 },
});
