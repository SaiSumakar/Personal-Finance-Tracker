import type { Taken } from "@/application/transaction.service";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { formatMoney } from "@/domain/money";
import { bumpLedger, notifyError } from "@/features/ledger/ledger.store";

/** After sorting out some unrecorded money: refreshes the ledger, says what is left, offers Undo (`alsoUndo` included). */
export function confirmTaken(taken: Taken, what: string, alsoUndo?: () => Promise<void>) {
  bumpLedger();
  const rest = taken.left > 0 ? `${formatMoney(taken.left)} still unrecorded` : "Nothing left unrecorded";
  showSnackbar(`${formatMoney(taken.added[0].amount)} · ${what}. ${rest}`, {
    label: "Undo",
    onPress: () => container().transactionService.undoTake(taken).then(alsoUndo).then(bumpLedger).catch(notifyError),
  });
}
