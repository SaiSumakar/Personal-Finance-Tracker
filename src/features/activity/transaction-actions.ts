import { Alert } from "react-native";

import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { today } from "@/domain/dates";
import type { Transaction } from "@/domain/entities/transaction";
import { formatMoney } from "@/domain/money";
import { bumpLedger, messageOf } from "@/features/ledger/ledger.store";
import { haptics } from "@/features/settings/haptics";

const fail = (e: unknown) => showSnackbar(messageOf(e));

/** Long-press menu for a transaction: repeat it today, or delete it (with Undo). */
export function showTransactionActions(t: Transaction) {
  const { transactionService } = container();

  const repeat = () =>
    transactionService
      .create({
        type: t.type,
        amount: t.amount,
        accountId: t.accountId,
        ...(t.type === "transfer" ? { toAccountId: t.toAccountId } : { categoryId: t.categoryId }),
        date: today(),
        note: t.note,
      })
      .then((added) => {
        bumpLedger();
        haptics.saved();
        showSnackbar(`Added ${formatMoney(added.amount)} for today`, {
          label: "Undo",
          onPress: () => transactionService.delete(added.id).then(bumpLedger).catch(fail),
        });
      })
      .catch(fail);

  const remove = () =>
    transactionService
      .delete(t.id)
      .then((deleted) => {
        bumpLedger();
        haptics.deleted();
        showSnackbar(`Deleted ${formatMoney(deleted.amount)}`, {
          label: "Undo",
          onPress: () => transactionService.restore(deleted).then(bumpLedger).catch(fail),
        });
      })
      .catch(fail);

  Alert.alert(formatMoney(t.amount), t.note ?? undefined, [
    { text: "Add again today", onPress: () => void repeat() },
    { text: "Delete", style: "destructive", onPress: () => void remove() },
    { text: "Cancel", style: "cancel" },
  ]);
}
