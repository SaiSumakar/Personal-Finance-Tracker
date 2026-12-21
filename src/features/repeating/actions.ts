import { format } from "date-fns";
import { Alert } from "react-native";

import type { Settled } from "@/application/repeating.service";
import { HIDDEN_AMOUNT } from "@/components/Amount";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { fromLocalDay, today, type LocalDay } from "@/domain/dates";
import type { RepeatingPayment } from "@/domain/entities/repeating";
import type { Transaction, TransactionType } from "@/domain/entities/transaction";
import type { RepeatSuggestion } from "@/domain/insights";
import { formatMoney } from "@/domain/money";
import { bumpLedger, notifyError } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

/** What settling a payment is called: the button, and the past tense in messages. */
export const paidLabel = (type: TransactionType) => (type === "income" ? "Received" : "Paid");

type PayOptions = Parameters<ReturnType<typeof container>["repeatingService"]["pay"]>[2];

/** Pays `due`. Asks first when an expense added by hand could already be it. Null when the person backs out. */
export async function pay(payment: RepeatingPayment, due: LocalDay, options: PayOptions): Promise<Settled | null> {
  const { repeatingService } = container();
  const found = await repeatingService.lookalike(payment, due, today());
  const answer = found ? await askIsThisIt(found) : "new";
  if (answer === "cancel") return null;
  return found && answer === "this" ? repeatingService.payWith(payment.id, due, found.id) : repeatingService.pay(payment.id, due, options);
}

const askIsThisIt = (t: Transaction) =>
  new Promise<"this" | "new" | "cancel">((resolve) => {
    const amount = useSettingsStore.getState().settings.hideBalances ? HIDDEN_AMOUNT : formatMoney(t.amount);
    Alert.alert(
      "Is this it?",
      `You already added ${t.note?.trim()}, ${amount}, on ${format(fromLocalDay(t.date), "d MMM")}.`,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve("cancel") },
        { text: "No, add another", onPress: () => resolve("new") },
        { text: "Yes, that's it", onPress: () => resolve("this") },
      ],
      { cancelable: true, onDismiss: () => resolve("cancel") },
    );
  });

/** After Paid or Skip: refreshes the ledger, says when it's next due, offers Undo. */
export function confirmSettled(settled: Settled) {
  const { before, transaction, next } = settled;
  bumpLedger();
  const what = transaction ? paidLabel(before.type).toLowerCase() : "skipped";
  showSnackbar(`${before.name} ${what}. Next on ${format(fromLocalDay(next), "d MMM")}`, {
    label: "Undo",
    onPress: () => container().repeatingService.undo(settled).then(bumpLedger).catch(notifyError),
  });
}

const setIgnored = (ignoredRepeats: string[]) => useSettingsStore.getState().update({ ignoredRepeats });
const ignored = () => useSettingsStore.getState().settings.ignoredRepeats;

/** Names (as `noteKey`) Trace should stop suggesting. */
export const ignoreRepeats = (keys: string[]) => setIgnored([...new Set([...ignored(), ...keys])]);

/** "No thanks". */
export async function refuse({ key, name }: RepeatSuggestion) {
  const before = ignored();
  await ignoreRepeats([key]);
  showSnackbar(`${name} won't be suggested again`, { label: "Undo", onPress: () => void setIgnored(before).catch(notifyError) });
}

/** Tracks the chosen suggestions and stops suggesting the rest. One Undo reverses both. */
export async function track(chosen: RepeatSuggestion[], rest: RepeatSuggestion[] = []) {
  const { repeatingService } = container();
  const before = ignored();
  const payments = await repeatingService.track(chosen);
  if (rest.length > 0) await ignoreRepeats(rest.map((s) => s.key));
  bumpLedger();
  const message =
    payments.length === 0 ? "Those won't be suggested again" : payments.length === 1 ? `Tracking ${payments[0].name}` : `Tracking ${payments.length} payments`;
  const undo = async () => {
    for (const p of payments) await repeatingService.delete(p.id);
    if (rest.length > 0) await setIgnored(before);
    bumpLedger();
  };
  showSnackbar(message, { label: "Undo", onPress: () => void undo().catch(notifyError) });
}
