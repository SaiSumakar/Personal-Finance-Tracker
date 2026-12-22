import { format } from "date-fns";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import type { AccountWithBalance } from "@/application/account.service";
import { useMoney } from "@/components/Amount";
import { ColorPicker } from "@/components/ColorPicker";
import { Button, Chip, Field, Segmented, TextField } from "@/components/controls";
import { container } from "@/di/container";
import { fromLocalDay } from "@/domain/dates";
import { ACCOUNT_TYPES, type AccountType } from "@/domain/entities/account";
import { amountError, minorToInput, parseMoney } from "@/domain/money";
import { belowZeroHint, isBelowZero } from "@/domain/top-up";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { ArchiveButton, confirmDelete, FormSkeleton, useFormAction } from "@/features/shared/form";
import { ACCOUNT_TYPE_LABELS } from "@/features/shared/options";
import { spacing, type, useColors } from "@/theme";

const TYPE_OPTIONS = ACCOUNT_TYPES.map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] }));

/** Create (`id` = "new") or edit an account. */
export function AccountFormScreen({ id }: { id: string }) {
  const isNew = id === "new";
  const { data } = useLedgerQuery(async () => {
    if (isNew) return { account: null, canDelete: false };
    const { accountService } = container();
    const [found, all, canDelete] = await Promise.all([
      accountService.get(id),
      accountService.list({ includeArchived: true }),
      accountService.canDelete(id),
    ]);
    const account: AccountWithBalance = all.find((a) => a.id === id) ?? { ...found, balance: found.openingBalance };
    return { account, canDelete };
  }, `account:${id}`);

  if (!data) return <FormSkeleton />;
  return <AccountForm account={data.account} canDelete={data.canDelete} />;
}

function AccountForm({ account, canDelete }: { account: AccountWithBalance | null; canDelete: boolean }) {
  const colors = useColors();
  const money = useMoney();
  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState<AccountType>(account?.type ?? "bank");
  const [opening, setOpening] = useState(account ? minorToInput(Math.abs(account.openingBalance)) : "");
  const [owed, setOwed] = useState((account?.openingBalance ?? 0) < 0);
  const [colorIndex, setColorIndex] = useState(account?.colorIndex ?? 0);
  const { run, errors, setErrors, message } = useFormAction();
  const { accountService } = container();

  const save = () => {
    const minor = opening.trim() === "" ? 0 : parseMoney(opening);
    if (minor === null) return setErrors({ openingBalance: amountError(opening, "Enter a balance like 2500 or 2500.50.") });
    const input = { name, type: kind, openingBalance: owed ? -minor : minor, colorIndex };
    void run(() => (account ? accountService.update(account.id, input) : accountService.create(input)), account ? "Account saved" : "Account added");
  };

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: account ? account.name : "New account" }} />
      {account && isBelowZero(account) && (
        <View style={styles.hint}>
          <Text style={[type.title, { color: colors.ink }]}>{money(-account.balance)} below zero</Text>
          <Text style={[type.body, { color: colors.inkMuted }]}>{belowZeroHint(account.type)}</Text>
          <Button label="Add a transfer or income" variant="tonal" onPress={() => router.push("/add")} />
        </View>
      )}
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} placeholder="e.g. HDFC Savings" maxLength={40} autoFocus={!account} />
      <Field label="Type">
        <Segmented options={TYPE_OPTIONS} value={kind} onChange={setKind} />
      </Field>
      <TextField
        label={!account ? "Current balance" : account.balanceAsOf ? `Balance on ${format(fromLocalDay(account.balanceAsOf), "d MMM yyyy")}` : "Opening balance"}
        value={opening}
        onChangeText={setOpening}
        error={errors.openingBalance}
        keyboardType="decimal-pad"
        placeholder="0"
      />
      {(!account || account.balanceAsOf) && (
        <Text style={[type.label, { color: colors.inkMuted }]}>
          {account
            ? "Transactions dated before then are already in it, so they don't change the balance."
            : "What it holds right now. Older transactions you add later won't change it."}
        </Text>
      )}
      <Chip label="This is money I owe (card dues, loan)" selected={owed} onPress={() => setOwed(!owed)} />
      <ColorPicker value={colorIndex} onChange={setColorIndex} />
      {message && <Text style={[type.body, { color: colors.danger }]}>{message}</Text>}
      <Button label={account ? "Save" : "Add account"} onPress={save} />
      {account && (
        <ArchiveButton
          archived={!!account.archivedAt}
          noun="Account"
          run={run}
          setArchived={(archived) => accountService.setArchived(account.id, archived)}
        />
      )}
      {account && canDelete && (
        <Button
          label="Delete account"
          icon="delete"
          variant="danger"
          onPress={() => confirmDelete(account.name, () => void run(() => accountService.delete(account.id), "Account deleted"))}
        />
      )}
      {account && !canDelete && (
        <Text style={[type.label, { color: colors.inkMuted }]}>This account has transactions or repeating payments, so it can be archived but not deleted.</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
  hint: { gap: spacing.sm, alignItems: "flex-start" },
});
