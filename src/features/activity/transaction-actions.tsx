import { StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Button } from "@/components/controls";
import { Sheet } from "@/components/Sheet";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { today } from "@/domain/dates";
import type { Transaction } from "@/domain/entities/transaction";
import { formatMoney } from "@/domain/money";
import { bumpLedger, messageOf } from "@/features/ledger/ledger.store";
import { spacing, type, useColors } from "@/theme";

const fail = (e: unknown) => showSnackbar(messageOf(e));

function repeat(t: Transaction) {
  const { transactionService } = container();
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
      showSnackbar(`Added ${formatMoney(added.amount)} for today`, {
        label: "Undo",
        onPress: () => transactionService.delete(added.id).then(bumpLedger).catch(fail),
      });
    })
    .catch(fail);
}

function remove(t: Transaction) {
  const { transactionService } = container();
  transactionService
    .delete(t.id)
    .then((deleted) => {
      bumpLedger();
      showSnackbar(`Deleted ${formatMoney(deleted.amount)}`, {
        label: "Undo",
        onPress: () => transactionService.restore(deleted).then(bumpLedger).catch(fail),
      });
    })
    .catch(fail);
}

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
          <Button label="Add again today" variant="tonal" icon="add" onPress={act(repeat)} />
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
