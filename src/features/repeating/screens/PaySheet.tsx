import { format } from "date-fns";
import { router } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, View } from "react-native";

import { useMoney } from "@/components/Amount";
import { AmountInput } from "@/components/AmountInput";
import { Calendar } from "@/components/Calendar";
import { Button, IconButton, ListRow } from "@/components/controls";
import { DetailDivider, DetailRow } from "@/components/DetailRow";
import { PickerSheet } from "@/components/PickerSheet";
import { Sheet } from "@/components/Sheet";
import { container } from "@/di/container";
import { dayLabel, fromLocalDay, today as todayOf, type LocalDay } from "@/domain/dates";
import type { RepeatingPayment } from "@/domain/entities/repeating";
import { amountError, minorToInput, parseMoney } from "@/domain/money";
import { messageOf, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs, withoutArchived } from "@/features/ledger/use-refs";
import { paletteColor, radius, spacing, type, useColors } from "@/theme";

import { confirmSettled, paidLabel, pay } from "../actions";

type Refs = NonNullable<ReturnType<typeof useRefs>["data"]>;
type SheetState = { open: boolean; close: () => void };

/** Settles one date of a repeating payment when something differs this time. Drawn over the current screen. */
export function PaySheet({ id, due }: { id: string; due: LocalDay }) {
  const colors = useColors();
  const [open, setOpen] = useState(true);
  const close = useCallback(() => setOpen(false), []);
  const refs = useRefs();
  const payment = useLedgerQuery(() => container().repeatingService.get(id), `pay:${id}`);

  if (payment.data && refs.data) return <PayForm payment={payment.data} due={due} refs={refs.data} open={open} close={close} />;
  const error = payment.error ?? refs.error;
  if (!error) return null;
  return (
    <Sheet inline open={open} onClose={close} onClosed={router.back} title="Repeating payment">
      <Text style={[type.body, { color: colors.danger }]}>{error}</Text>
    </Sheet>
  );
}

function PayForm({ payment, due, refs, open, close }: { payment: RepeatingPayment; due: LocalDay; refs: Refs } & SheetState) {
  const colors = useColors();
  const money = useMoney();
  const today = todayOf();
  // As it was when the sheet opened: saving reloads `payment`.
  const [usual] = useState(payment.amount);
  const [text, setText] = useState(minorToInput(usual));
  const [accountId, setAccountId] = useState(payment.accountId);
  const [date, setDate] = useState<LocalDay>(today);
  const [keepAmount, setKeepAmount] = useState(false);
  const [picker, setPicker] = useState<"account" | "date" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Blocks a second save from a quick double tap, before `saving` has re-rendered.
  const busy = useRef(false);

  const { type: kind } = payment;
  const amount = parseMoney(text);
  const changed = !!amount && amount !== usual;
  const paid = paidLabel(kind);
  const day = format(fromLocalDay(due), "d MMM");

  const show = (which: "account" | "date") => {
    Keyboard.dismiss();
    setPicker(which);
  };

  const save = async () => {
    if (busy.current) return;
    if (!amount) return setError(amountError(text, "Enter an amount like 649 or 649.50."));
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const settled = await pay(payment, due, { date, amount, accountId, keepAmount: changed && keepAmount });
      if (!settled) {
        busy.current = false;
        setSaving(false);
        return;
      }
      Keyboard.dismiss();
      close();
      confirmSettled(settled);
    } catch (e) {
      busy.current = false;
      setSaving(false);
      setError(messageOf(e));
    }
  };

  return (
    <>
      <Sheet
        inline
        open={open}
        onClose={close}
        onClosed={router.back}
        title={payment.name}
        headerRight={<IconButton icon="close" label="Close" onPress={close} />}
        footer={
          <View style={styles.footer}>
            {error && (
              <Text accessibilityLiveRegion="polite" style={[type.label, { color: colors.danger }]}>
                {error}
              </Text>
            )}
            <Button label={`Save as ${paid.toLowerCase()}`} onPress={() => void save()} busy={saving} />
          </View>
        }
      >
        <Text style={[type.label, { color: due <= today ? colors.warning : colors.inkMuted }]}>
          {due === today ? `Due today, ${day}` : due < today ? `Was due ${day}` : `Due ${day}`}
        </Text>
        <AmountInput
          value={text}
          onChange={(t) => {
            setText(t);
            setError(null);
          }}
        />
        <View style={[styles.group, { backgroundColor: colors.track }]}>
          <DetailRow
            icon="wallet"
            label={kind === "income" ? "Into" : kind === "transfer" ? "From" : "Paid from"}
            value={refs.accountById.get(accountId)?.name ?? ""}
            onPress={() => show("account")}
          />
          {payment.toAccountId && (
            <>
              <DetailDivider />
              <DetailRow icon="transfer" label="To" value={refs.accountById.get(payment.toAccountId)?.name ?? ""} />
            </>
          )}
          <DetailDivider />
          <DetailRow icon="calendar" label={`${paid} on`} value={dayLabel(date, today)} onPress={() => show("date")} />
        </View>
        {changed && (
          <View style={styles.keep}>
            <ListRow title={`Use ${money(amount)} from now on`} subtitle={`Was ${money(usual)}`} on={keepAmount} onPress={() => setKeepAmount(!keepAmount)} />
          </View>
        )}
      </Sheet>

      <PickerSheet
        open={picker === "account"}
        title={kind === "income" ? "Into which account?" : "From which account?"}
        items={withoutArchived(refs.accounts, [])
          .filter((a) => a.id !== payment.toAccountId)
          .map((a) => ({ id: a.id, label: a.name, color: paletteColor(colors, a.colorIndex) }))}
        selectedId={accountId}
        onPick={setAccountId}
        onClose={() => setPicker(null)}
      />
      <Sheet open={picker === "date"} onClose={() => setPicker(null)} title={`${paid} on`}>
        <Calendar
          value={date}
          max={today}
          onChange={(d) => {
            setDate(d);
            setPicker(null);
          }}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: radius.xl, overflow: "hidden" },
  keep: { marginHorizontal: -spacing.lg },
  footer: { gap: spacing.sm },
});
