import { format } from "date-fns";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Button } from "@/components/controls";
import { DetailDivider, DetailRow } from "@/components/DetailRow";
import { Sheet } from "@/components/Sheet";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { fromLocalDay, today as todayOf, type LocalDay } from "@/domain/dates";
import type { RepeatingPayment } from "@/domain/entities/repeating";
import { noteKey } from "@/domain/entities/transaction";
import { repeatLabel, repeatOn } from "@/domain/repeating";
import { bumpLedger, notifyError, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs } from "@/features/ledger/use-refs";
import { radius, spacing, type, useColors } from "@/theme";

import { confirmSettled, ignoreRepeats, paidLabel, pay } from "../actions";
import { dueText } from "../due-text";

/** Past payments shown. */
const RECENT = 3;

export type RepeatingItem = { payment: RepeatingPayment; due: LocalDay };

/** One repeating payment: how it repeats, what was paid, and Paid when it is due, edit, pause or delete. */
export function PaymentSheet({ item, onClose }: { item: RepeatingItem | null; onClose: () => void }) {
  // Keeps the last one on screen while the sheet slides away.
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);
  return (
    <Sheet open={item !== null} onClose={onClose} title={shown?.payment.name} footer={shown && <Actions {...shown} open={item !== null} onClose={onClose} />}>
      {shown && <Details {...shown} />}
    </Sheet>
  );
}

function Details({ payment, due }: RepeatingItem) {
  const colors = useColors();
  const refs = useRefs().data;
  const { data: past } = useLedgerQuery(() => container().repeatingService.past(payment), `past:${payment.id}`);
  const account = (id: string | null) => (id && refs?.accountById.get(id)?.name) || "";
  const { type: kind } = payment;
  const on = repeatOn(payment);

  return (
    <>
      <View>
        <Amount value={payment.amount} role="balance" kind={kind === "income" ? "income" : "plain"} />
        <Text style={[type.label, { color: colors.inkMuted }]}>
          {repeatLabel(payment)}
          {on && ` ${on.charAt(0).toLowerCase()}${on.slice(1)}`}
        </Text>
      </View>
      <View style={[styles.group, { backgroundColor: colors.track }]}>
        <DetailRow icon="calendar" label="Next" value={payment.pausedAt ? "Paused" : dueText(due, todayOf())} />
        <DetailDivider />
        <DetailRow icon="wallet" label={kind === "income" ? "Into" : kind === "transfer" ? "From" : "Paid from"} value={account(payment.accountId)} />
        <DetailDivider />
        {kind === "transfer" ? (
          <DetailRow icon="transfer" label="To" value={account(payment.toAccountId)} />
        ) : (
          <DetailRow icon="category" label="Category" value={(payment.categoryId && refs?.categoryById.get(payment.categoryId)?.name) || ""} />
        )}
      </View>
      {past && past.length > 0 && (
        <View style={styles.past}>
          <Text style={[type.label, { color: colors.inkMuted }]}>{kind === "income" ? "Already received" : "Already paid"}</Text>
          {past.slice(0, RECENT).map((t) => (
            <View key={t.id} accessible style={styles.pastRow}>
              <Text style={[type.body, { color: colors.ink }]}>{format(fromLocalDay(t.date), "d MMM yyyy")}</Text>
              <Amount value={t.amount} />
            </View>
          ))}
        </View>
      )}
    </>
  );
}

function Actions({ payment, due, open, onClose }: RepeatingItem & { open: boolean; onClose: () => void }) {
  const { id, name, pausedAt } = payment;

  const act = (change: () => Promise<string>, undo?: () => Promise<void>) => {
    onClose();
    change()
      .then((message) => {
        bumpLedger();
        showSnackbar(message, undo && { label: "Undo", onPress: () => void undo().then(bumpLedger).catch(notifyError) });
      })
      .catch(notifyError);
  };
  const today = todayOf();
  const settle = () => {
    // A second tap while the sheet slides away.
    if (!open) return;
    onClose();
    pay(payment, due, { date: today })
      .then((settled) => settled && confirmSettled(settled))
      .catch(notifyError);
  };
  const togglePause = () =>
    act(async () => {
      const saved = await container().repeatingService.setPaused(id, !pausedAt, todayOf());
      return saved.pausedAt ? `${name} is paused` : `${name} is back. Next on ${format(fromLocalDay(saved.nextDue), "d MMM")}`;
    }, () => container().repeatingService.undoPaused(payment));
  const stop = async () => {
    // Its history still looks monthly: without this, Home would suggest it straight back.
    if (payment.type === "expense") await ignoreRepeats([noteKey(name)]);
    await container().repeatingService.delete(id);
    return `${name} no longer repeats`;
  };
  const remove = () =>
    Alert.alert(`Delete ${name}?`, "It stops repeating. Payments you already recorded stay.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => act(stop) },
    ]);

  return (
    <View style={styles.actions}>
      {!pausedAt && due <= today && <Button label={paidLabel(payment.type)} icon="check" onPress={settle} />}
      <Button
        label="Edit"
        icon="edit"
        variant="tonal"
        onPress={() => {
          onClose();
          router.push(`/repeating/${id}`);
        }}
      />
      <View style={styles.pair}>
        <View style={styles.flex}>
          <Button label={pausedAt ? "Resume" : "Pause"} icon={pausedAt ? "resume" : "pause"} variant="outline" onPress={togglePause} />
        </View>
        <View style={styles.flex}>
          <Button label="Delete" icon="delete" variant="danger" onPress={remove} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: radius.xl, overflow: "hidden" },
  past: { gap: spacing.sm },
  pastRow: { flexDirection: "row", justifyContent: "space-between" },
  actions: { gap: spacing.sm },
  pair: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
});
