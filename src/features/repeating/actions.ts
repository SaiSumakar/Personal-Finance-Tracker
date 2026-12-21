import { format } from "date-fns";

import type { Settled } from "@/application/repeating.service";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { fromLocalDay } from "@/domain/dates";
import type { TransactionType } from "@/domain/entities/transaction";
import type { RepeatSuggestion } from "@/domain/insights";
import { bumpLedger, notifyError } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";

/** What settling a payment is called: the button, and the past tense in messages. */
export const paidLabel = (type: TransactionType) => (type === "income" ? "Received" : "Paid");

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
