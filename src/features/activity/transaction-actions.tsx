import { StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Button } from "@/components/controls";
import { Sheet } from "@/components/Sheet";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { UNRECORDED_ID } from "@/domain/catch-up";
import { today } from "@/domain/dates";
import type { Transaction } from "@/domain/entities/transaction";
import { formatMoney } from "@/domain/money";
import { bumpLedger, notifyError } from "@/features/ledger/ledger.store";
import { spacing, type, useColors } from "@/theme";

/** After adding `added`: refreshes the ledger and offers Undo, which deletes it again. */
export const confirmAdded = (added: Transaction, message: string) => confirmAddedAll([added], message);

/** The same for several saved together: one Undo takes them all back, `alsoUndo` included. */
export function confirmAddedAll(added: Transaction[], message: string, alsoUndo?: () => Promise<void>) {
  bumpLedger();
  showSnackbar(message, {
    label: "Undo",
    onPress: () => container().transactionService.deleteAll(added.map((t) => t.id)).then(alsoUndo).then(bumpLedger).catch(notifyError),
  });
}

/** Deletes a transaction and offers Undo, which puts the same one back. Rejects if the delete fails. */
export async function deleteWithUndo(id: string): Promise<void> {
  const { transactionService } = container();
  const deleted = await transactionService.delete(id);
  bumpLedger();
  showSnackbar(`Deleted ${formatMoney(deleted.amount)}`, {
    label: "Undo",
    onPress: () => transactionService.restore(deleted).then(bumpLedger).catch(notifyError),
  });
}

function repeat(t: Transaction) {
  container()
    .transactionService.create({
      type: t.type,
      amount: t.amount,
      accountId: t.accountId,
      ...(t.type === "transfer" ? { toAccountId: t.toAccountId } : { categoryId: t.categoryId }),
      date: today(),
      note: t.note,
    })
    .then((added) => confirmAdded(added, `Added ${formatMoney(added.amount)} for today`))
    .catch(notifyError);
}

const remove = (t: Transaction) => void deleteWithUndo(t.id).catch(notifyError);

/** Long-press actions for a transaction: repeat it today, or delete it (with Undo). */
export function TransactionActionsSheet({
  transaction: t,
  title,
  onClose,
}: {
  transaction: Transaction | null;
  title: string;
  onClose: () => void;
}) {
  const colors = useColors();
  const act = (fn: (t: Transaction) => void) => () => {
    if (t) fn(t);
    onClose();
  };
  return (
    <Sheet open={t !== null} onClose={onClose} title={title}>
      {t && (
        <View style={styles.body}>
          <View style={styles.summary}>
            <Amount value={t.amount} role="balance" kind={t.type === "transfer" ? "plain" : t.type} />
            {t.note ? <Text style={[type.body, { color: colors.inkMuted }]}>{t.note}</Text> : null}
          </View>
          {t.categoryId !== UNRECORDED_ID && <Button label="Add again today" variant="tonal" icon="add" onPress={act(repeat)} />}
          <Button label="Delete" variant="danger" icon="delete" onPress={act(remove)} />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
  summary: { gap: spacing.xs, marginBottom: spacing.sm },
});
