import type { Taken } from "@/application/transaction.service";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { takenMessage } from "@/domain/catch-up";
import { bumpLedger, notifyError } from "@/features/ledger/ledger.store";

/** After sorting out some unrecorded money: refreshes the ledger, says what was taken and what is left, offers Undo (`alsoUndo` included). */
export function confirmTaken(taken: Taken, what: string, alsoUndo?: () => Promise<void>) {
  bumpLedger();
  const message = takenMessage({ amount: taken.added[0].amount, from: taken.originals.map((o) => o.date), extra: taken.extra, left: taken.left }, what);
  showSnackbar(message, {
    label: "Undo",
    onPress: () => container().transactionService.undoTake(taken).then(alsoUndo).then(bumpLedger).catch(notifyError),
  });
}
