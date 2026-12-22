import { format } from "date-fns";
import { Alert } from "react-native";

import type { Settled } from "@/application/repeating.service";
import { HIDDEN_AMOUNT } from "@/components/Amount";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { unrecordedFor } from "@/domain/catch-up";
import { fromLocalDay, today, type LocalDay } from "@/domain/dates";
import type { RepeatingPayment } from "@/domain/entities/repeating";
import type { Transaction, TransactionType } from "@/domain/entities/transaction";
import type { RepeatSuggestion } from "@/domain/insights";
import { formatMoney } from "@/domain/money";
import { bumpLedger, notifyError } from "@/features/ledger/ledger.store";
import { withUnarchive } from "@/features/shared/unarchive";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

/** What settling a payment is called: the button, and the past tense in messages. */
export const paidLabel = (type: TransactionType) => (type === "income" ? "Received" : "Paid");

type ServiceOptions = Parameters<ReturnType<typeof container>["repeatingService"]["pay"]>[2];
/** Without a `date`, it is today, or for a late payment the day the person picks. */
type PayOptions = Omit<ServiceOptions, "date"> & { date?: LocalDay };

/** `undo` when it takes more than the service's own. */
type Done = Settled & { undo?: () => Promise<void> };

/**
 * Pays `due`. Asks first when an expense added by hand could already be it, or unrecorded money could
 * already hold it, and which day a late one was paid. Null when the person backs out.
 */
export async function pay(payment: RepeatingPayment, due: LocalDay, options: PayOptions = {}): Promise<Done | null> {
  const { repeatingService } = container();
  const found = await repeatingService.lookalike(payment, due, today());
  const answer = found ? await askIsThisIt(found) : "new";
  if (answer === "cancel") return null;
  if (found && answer === "this") return repeatingService.payWith(payment.id, due, found.id);
  const taken = await payFromUnrecorded(payment, due, options);
  if (taken !== undefined) return taken;
  const date = options.date ?? (due < today() ? await askWhichDay(payment, due) : today());
  if (date === null) return null;
  // Its account or category may have been archived since: the person can unarchive it and go on.
  return (await withUnarchive(() => repeatingService.pay(payment.id, due, { ...options, date })))?.value ?? null;
}

/** A balance check may have counted this payment as unrecorded: paying it again would count it twice. Undefined when it didn't. */
async function payFromUnrecorded(payment: RepeatingPayment, due: LocalDay, options: PayOptions): Promise<Done | null | undefined> {
  if (payment.type !== "expense") return undefined;
  const { repeatingService, transactionService } = container();
  const { amount = payment.amount, accountId = payment.accountId } = options;
  const chosen = options.date ?? today();
  const day = due < chosen ? due : chosen;
  const leftovers = unrecordedFor(await transactionService.unrecorded(), accountId, day);
  const waiting = leftovers.reduce((total, l) => total + l.amount, 0);
  if (waiting < amount) return undefined;
  const answer = await askWasUnrecorded(payment.name, waiting);
  if (answer !== "this") return answer === "cancel" ? null : undefined;

  // Its own day if that was chosen and the money had left by then.
  const date = chosen <= leftovers[leftovers.length - 1].date ? chosen : day;
  const input = { type: "expense", amount, accountId, categoryId: payment.categoryId, date, note: payment.name };
  const took = await withUnarchive(() => transactionService.takeFromUnrecorded(leftovers.map((l) => l.id), input, false, { repeatingId: payment.id, repeatingDue: due }));
  if (!took) return null;
  const taken = took.value;
  // Paid by now, so a failure from here on mustn't invite paying it again.
  if (options.keepAmount) await repeatingService.setAmount(payment.id, amount).catch(notifyError);
  const next = (await repeatingService.listWithDue()).find((i) => i.payment.id === payment.id)?.due ?? due;
  const undo = async () => {
    await transactionService.undoTake(taken);
    if (options.keepAmount) await repeatingService.setAmount(payment.id, payment.amount);
  };
  return { before: payment, transaction: taken.added[0], added: true, next, undo };
}

const shown = (amount: number) => (useSettingsStore.getState().settings.hideBalances ? HIDDEN_AMOUNT : formatMoney(amount));

const ask = (title: string, body: string, no: string, yes: string) =>
  new Promise<"this" | "new" | "cancel">((resolve) => {
    Alert.alert(
      title,
      body,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve("cancel") },
        { text: no, onPress: () => resolve("new") },
        { text: yes, onPress: () => resolve("this") },
      ],
      { cancelable: true, onDismiss: () => resolve("cancel") },
    );
  });

const askIsThisIt = (t: Transaction) =>
  ask("Is this it?", `You already added ${t.note?.trim()}, ${shown(t.amount)}, on ${format(fromLocalDay(t.date), "d MMM")}.`, "No, add another", "Yes, that's it");

const askWasUnrecorded = (name: string, waiting: number) =>
  ask(
    `Was ${name} part of your unrecorded money?`,
    `${shown(waiting)} is unrecorded in this account. If ${name} was part of it, Trace takes it from there, so it isn't counted twice.`,
    "No, add it",
    "Yes, take it",
  );

/** The day decides which month it counts in, so a late one isn't quietly today's. */
async function askWhichDay({ name, type }: RepeatingPayment, due: LocalDay): Promise<LocalDay | null> {
  const day = format(fromLocalDay(due), "d MMM");
  const answer = await ask(`When was ${name} ${paidLabel(type).toLowerCase()}?`, `It was due on ${day}. The day decides which month it counts in.`, "Today", `On ${day}`);
  return answer === "cancel" ? null : answer === "this" ? due : today();
}

/** After Paid or Skip: refreshes the ledger, says when it's next due, offers Undo. */
export function confirmSettled(settled: Done) {
  const { before, transaction, next } = settled;
  bumpLedger();
  const what = transaction ? paidLabel(before.type).toLowerCase() : "skipped";
  const nextDay = format(fromLocalDay(next), "d MMM");
  showSnackbar(`${before.name} ${what}. ${next < today() ? `Next one is late (${nextDay})` : `Next on ${nextDay}`}`, {
    label: "Undo",
    onPress: () => void (settled.undo?.() ?? container().repeatingService.undo(settled)).then(bumpLedger).catch(notifyError),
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
