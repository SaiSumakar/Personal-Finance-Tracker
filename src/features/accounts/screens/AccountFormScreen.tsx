import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";

import type { AccountWithBalance } from "@/application/account.service";
import { ValidationError } from "@/application/errors";
import { ColorPicker } from "@/components/ColorPicker";
import { Button, Chip, Segmented, TextField } from "@/components/controls";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { ACCOUNT_TYPES, type AccountType } from "@/domain/entities/account";
import { parseMoney } from "@/domain/money";
import { minorToInput } from "@/domain/quick-entry";
import { Bone, Skeleton } from "@/components/Skeleton";
import { bumpLedger, messageOf, useLedgerQuery } from "@/features/ledger/ledger.store";
import { spacing, type, useColors } from "@/theme";

import { ACCOUNT_TYPE_LABELS } from "./AccountsScreen";

const TYPE_OPTIONS = ACCOUNT_TYPES.map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] }));

/** Create (`id` = "new") or edit an account. */
export function AccountFormScreen({ id }: { id: string }) {
  const isNew = id === "new";
  const { data } = useLedgerQuery(async () => {
    if (isNew) return { account: null, canDelete: false };
    const { accountService } = container();
    const accounts = await accountService.list({ includeArchived: true });
    return { account: accounts.find((a) => a.id === id) ?? null, canDelete: await accountService.canDelete(id) };
  }, `account:${id}`);

  if (!data)
    return (
      <Skeleton label="Loading">
        <View style={{ padding: spacing.lg, gap: spacing.lg }}>
          <Bone height={48} />
          <Bone height={40} round />
          <Bone height={48} />
          <Bone height={48} round />
        </View>
      </Skeleton>
    );
  return <AccountForm account={data.account} canDelete={data.canDelete} />;
}

function AccountForm({ account, canDelete }: { account: AccountWithBalance | null; canDelete: boolean }) {
  const colors = useColors();
  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState<AccountType>(account?.type ?? "bank");
  const [opening, setOpening] = useState(account ? minorToInput(Math.abs(account.openingBalance)) : "");
  const [owed, setOwed] = useState((account?.openingBalance ?? 0) < 0);
  const [colorIndex, setColorIndex] = useState(account?.colorIndex ?? 0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      bumpLedger();
      router.back();
      showSnackbar(done);
    } catch (e) {
      setErrors(e instanceof ValidationError ? e.fields : {});
      setMessage(messageOf(e));
    }
  };

  const save = () => {
    const minor = opening.trim() === "" ? 0 : parseMoney(opening);
    if (minor === null) return setErrors({ openingBalance: "Enter a balance like 2500 or 2500.50." });
    const input = { name, type: kind, openingBalance: owed ? -minor : minor, colorIndex };
    const { accountService } = container();
    void run(() => (account ? accountService.update(account.id, input) : accountService.create(input)), account ? "Account saved" : "Account added");
  };

  const remove = () =>
    Alert.alert(`Delete ${account?.name}?`, "This can't be undone. It has no transactions, so no history is lost.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void run(() => container().accountService.delete(account!.id), "Account deleted") },
    ]);

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: account ? account.name : "New account" }} />
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} placeholder="e.g. HDFC Savings" maxLength={40} autoFocus={!account} />
      <View style={styles.field}>
        <Text style={[type.label, { color: colors.inkMuted }]}>Type</Text>
        <Segmented options={TYPE_OPTIONS} value={kind} onChange={setKind} />
      </View>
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
        <Button
          label={account.archivedAt ? "Unarchive" : "Archive"}
          icon={account.archivedAt ? "unarchive" : "archive"}
          variant="outline"
          onPress={() =>
            void run(
              () => container().accountService.setArchived(account.id, !account.archivedAt),
              account.archivedAt ? "Account unarchived" : "Account archived. Its history stays.",
            )
          }
        />
      )}
      {account && canDelete && <Button label="Delete account" icon="delete" variant="danger" onPress={remove} />}
      {account && !canDelete && (
        <Text style={[type.label, { color: colors.inkMuted }]}>This account has transactions, so it can be archived but not deleted.</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
  field: { gap: spacing.xs },
});
