import { router } from "expo-router";

import { Amount } from "@/components/Amount";
import { container } from "@/di/container";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { ArchivableList } from "@/features/shared/ArchivableList";
import { ACCOUNT_TYPE_LABELS } from "@/features/shared/options";

export function AccountsScreen() {
  const { data, error } = useLedgerQuery(() => container().accountService.list({ includeArchived: true }), "accounts");
  return (
    <ArchivableList
      items={data}
      error={error}
      noun="accounts"
      activeTitle="Active"
      addLabel="Add account"
      onAdd={() => router.push("/accounts/new")}
      onOpen={(a) => router.push(`/accounts/${a.id}`)}
      subtitle={(a) => ACCOUNT_TYPE_LABELS[a.type]}
      right={(a) => <Amount value={a.balance} />}
    />
  );
}
