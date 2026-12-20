import type { Taken } from "@/application/transaction.service";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { formatMoney } from "@/domain/money";
import { bumpLedger, notifyError } from "@/features/ledger/ledger.store";

/** After sorting out some unrecorded money: refreshes the ledger, says what is left, offers Undo. */
export function confirmTaken(taken: Taken, categoryName: string) {
  bumpLedger();
  const rest = taken.left > 0 ? `${formatMoney(taken.left)} still unrecorded` : "Nothing left unrecorded";
  showSnackbar(`${formatMoney(taken.added[0].amount)} · ${categoryName}. ${rest}`, {
    label: "Undo",
    onPress: () => container().transactionService.undoTake(taken).then(bumpLedger).catch(notifyError),
  });
}
