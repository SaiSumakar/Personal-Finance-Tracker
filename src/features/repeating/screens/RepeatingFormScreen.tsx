import { Stack } from "expo-router";
import { useState } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, View } from "react-native";

import { Calendar } from "@/components/Calendar";
import { Button, Field, Segmented, TextField } from "@/components/controls";
import { DetailDivider, DetailRow } from "@/components/DetailRow";
import { PickerSheet } from "@/components/PickerSheet";
import { Sheet } from "@/components/Sheet";
import { container } from "@/di/container";
import { UNRECORDED_ID } from "@/domain/catch-up";
import { dayLabel, today as todayOf, type LocalDay } from "@/domain/dates";
import type { TransactionType } from "@/domain/entities/transaction";
import { amountError, minorToInput, parseMoney } from "@/domain/money";
import { repeatLabel } from "@/domain/repeating";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs, withoutArchived } from "@/features/ledger/use-refs";
import { FormSkeleton, useFormAction } from "@/features/shared/form";
import { TRANSACTION_TYPE_OPTIONS } from "@/features/shared/options";
import { paletteColor, radius, spacing, type, useColors } from "@/theme";

import type { RepeatingItem } from "../components/PaymentSheet";
import { RepeatSheet, type Rhythm } from "../components/RepeatSheet";

type Refs = NonNullable<ReturnType<typeof useRefs>["data"]>;

/** Create (`id` = "new") or edit a repeating payment. */
export function RepeatingFormScreen({ id }: { id: string }) {
  const colors = useColors();
  const refs = useRefs().data;
  const { data, error } = useLedgerQuery(async () => {
    if (id === "new") return { editing: null };
    const { repeatingService } = container();
    const payment = await repeatingService.get(id);
    const due = (await repeatingService.listWithDue()).find((i) => i.payment.id === id)?.due ?? payment.nextDue;
    return { editing: { payment, due } };
  }, `repeating:${id}`);

  // Saving reloads this query too: what is on screen stays.
  if (data && refs) return <RepeatingForm editing={data.editing} refs={refs} />;
  if (error) return <Text style={[type.body, styles.body, { color: colors.danger }]}>{error}</Text>;
  return <FormSkeleton />;
}

function RepeatingForm({ editing, refs }: { editing: RepeatingItem | null; refs: Refs }) {
  const colors = useColors();
  const today = todayOf();
  const payment = editing?.payment;
  const accounts = withoutArchived(refs.accounts, [payment?.accountId, payment?.toAccountId]);

  const [name, setName] = useState(payment?.name ?? "");
  const [kind, setKind] = useState<TransactionType>(payment?.type ?? "expense");
  const [amount, setAmount] = useState(payment ? minorToInput(payment.amount) : "");
  const [accountId, setAccountId] = useState<string | null>(payment?.accountId ?? accounts[0]?.id ?? null);
  const [toAccountId, setToAccountId] = useState<string | null>(payment?.toAccountId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(payment?.categoryId ?? null);
  const [rhythm, setRhythm] = useState<Rhythm>({ unit: payment?.unit ?? "month", every: payment?.every ?? 1 });
  const [next, setNext] = useState<LocalDay>(editing?.due ?? today);
  const [picker, setPicker] = useState<"from" | "to" | "category" | "repeat" | "next" | null>(null);
  const { run, errors, setErrors, message } = useFormAction();

  const categories = withoutArchived(refs.categories, [payment?.categoryId]).filter((c) => c.kind === kind && c.id !== UNRECORDED_ID);
  const accountName = (aid: string | null) => (aid && refs.accountById.get(aid)?.name) || "Pick an account";
  const accountItems = (except?: string | null) =>
    accounts.filter((a) => a.id !== except).map((a) => ({ id: a.id, label: a.name, color: paletteColor(colors, a.colorIndex) }));

  const show = (which: typeof picker) => {
    Keyboard.dismiss();
    setPicker(which);
  };
  const close = () => setPicker(null);

  const save = () => {
    const minor = parseMoney(amount);
    if (!minor) return setErrors({ amount: amountError(amount, "Enter an amount like 649 or 649.50.") });
    // Dates left alone keep counting from the first one, so the 31st stays the 31st.
    const sameDates = editing && next === editing.due && rhythm.unit === editing.payment.unit && rhythm.every === editing.payment.every;
    const input = {
      type: kind,
      name,
      amount: minor,
      accountId,
      ...(kind === "transfer" ? { toAccountId } : { categoryId }),
      ...rhythm,
      start: sameDates ? editing.payment.start : next,
    };
    const { repeatingService } = container();
    void run(
      () => (editing ? repeatingService.update(editing.payment.id, input, !sameDates) : repeatingService.create(input)),
      editing ? "Saved" : `${name.trim()} added`,
    );
  };

  // The rows below have no line of their own for an error; the two fields do.
  const rowError = errors.name || errors.amount ? null : message;

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: payment ? payment.name : "New repeating payment" }} />
      <Segmented
        options={TRANSACTION_TYPE_OPTIONS}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setCategoryId(null);
        }}
      />
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} placeholder="e.g. Rent" maxLength={200} autoFocus={!payment} />
      <TextField label="Amount" value={amount} onChangeText={setAmount} error={errors.amount} keyboardType="decimal-pad" placeholder="0" />

      <Field label="Details">
        <View style={[styles.group, { backgroundColor: colors.surface }]}>
          {kind !== "transfer" && (
            <>
              <DetailRow
                icon="category"
                label="Category"
                value={(categoryId && refs.categoryById.get(categoryId)?.name) || "Pick a category"}
                onPress={() => show("category")}
              />
              <DetailDivider />
            </>
          )}
          <DetailRow
            icon="wallet"
            label={kind === "income" ? "Into" : kind === "transfer" ? "From" : "Paid from"}
            value={accountName(accountId)}
            onPress={() => show("from")}
          />
          {kind === "transfer" && (
            <>
              <DetailDivider />
              <DetailRow icon="transfer" label="To" value={accountName(toAccountId)} onPress={() => show("to")} />
            </>
          )}
          <DetailDivider />
          <DetailRow icon="repeat" label="Repeats" value={repeatLabel(rhythm)} onPress={() => show("repeat")} />
          <DetailDivider />
          <DetailRow icon="calendar" label="Next date" value={dayLabel(next, today)} onPress={() => show("next")} />
        </View>
      </Field>

      {rowError && (
        <Text accessibilityLiveRegion="polite" style={[type.body, { color: colors.danger }]}>
          {rowError}
        </Text>
      )}
      <Button label={payment ? "Save" : "Add"} onPress={save} />

      <PickerSheet
        open={picker === "category"}
        title="Category"
        items={categories.map((c) => ({ id: c.id, label: c.name, color: paletteColor(colors, c.colorIndex) }))}
        selectedId={categoryId}
        onPick={setCategoryId}
        onClose={close}
      />
      <PickerSheet
        open={picker === "from"}
        title={kind === "income" ? "Into which account?" : "From which account?"}
        items={accountItems()}
        selectedId={accountId}
        onPick={(a) => {
          setAccountId(a);
          if (a === toAccountId) setToAccountId(null);
        }}
        onClose={close}
      />
      <PickerSheet
        open={picker === "to"}
        title="To which account?"
        items={accountItems(accountId)}
        selectedId={toAccountId}
        onPick={setToAccountId}
        onClose={close}
      />
      <RepeatSheet open={picker === "repeat"} value={rhythm} start={next} onPick={(r) => r && setRhythm(r)} onClose={close} />
      <Sheet open={picker === "next"} onClose={close} title="Next date">
        <Calendar
          value={next}
          onChange={(d) => {
            setNext(d);
            close();
          }}
        />
      </Sheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
  group: { borderRadius: radius.xl, overflow: "hidden" },
});
