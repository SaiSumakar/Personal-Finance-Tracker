import { Stack } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";

import { ColorPicker } from "@/components/ColorPicker";
import { Button, Chip, Field, Segmented, TextField } from "@/components/controls";
import { container } from "@/di/container";
import { ACCOUNT_TYPES, type Account, type AccountType } from "@/domain/entities/account";
import { minorToInput, parseMoney } from "@/domain/money";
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
    const [account, canDelete] = await Promise.all([accountService.get(id), accountService.canDelete(id)]);
    return { account, canDelete };
  }, `account:${id}`);

  if (!data) return <FormSkeleton />;
  return <AccountForm account={data.account} canDelete={data.canDelete} />;
}

function AccountForm({ account, canDelete }: { account: Account | null; canDelete: boolean }) {
  const colors = useColors();
  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState<AccountType>(account?.type ?? "bank");
  const [opening, setOpening] = useState(account ? minorToInput(Math.abs(account.openingBalance)) : "");
  const [owed, setOwed] = useState((account?.openingBalance ?? 0) < 0);
  const [colorIndex, setColorIndex] = useState(account?.colorIndex ?? 0);
  const { run, errors, setErrors, message } = useFormAction();
  const { accountService } = container();

  const save = () => {
    const minor = opening.trim() === "" ? 0 : parseMoney(opening);
    if (minor === null) return setErrors({ openingBalance: "Enter a balance like 2500 or 2500.50." });
    const input = { name, type: kind, openingBalance: owed ? -minor : minor, colorIndex };
    void run(() => (account ? accountService.update(account.id, input) : accountService.create(input)), account ? "Account saved" : "Account added");
  };

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: account ? account.name : "New account" }} />
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} placeholder="e.g. HDFC Savings" maxLength={40} autoFocus={!account} />
      <Field label="Type">
        <Segmented options={TYPE_OPTIONS} value={kind} onChange={setKind} />
      </Field>
      <TextField
        label={account ? "Opening balance" : "Current balance"}
        value={opening}
        onChangeText={setOpening}
        error={errors.openingBalance}
        keyboardType="decimal-pad"
        placeholder="0"
      />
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
        <Text style={[type.label, { color: colors.inkMuted }]}>This account has transactions, so it can be archived but not deleted.</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
});
