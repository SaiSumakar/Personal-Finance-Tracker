import { router, Stack } from "expo-router";
import { ScrollView } from "react-native";

import { Amount } from "@/components/Amount";
import { Dot, Group, ListRow } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { HeaderAdd } from "@/components/HeaderAdd";
import { container } from "@/di/container";
import { RowsSkeleton, Skeleton } from "@/components/Skeleton";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { paletteColor, spacing, useColors } from "@/theme";

export const ACCOUNT_TYPE_LABELS = { cash: "Cash", bank: "Bank", card: "Card", wallet: "Wallet" } as const;

export function AccountsScreen() {
  const colors = useColors();
  const { data, error } = useLedgerQuery(() => container().accountService.list({ includeArchived: true }), "accounts");
  const active = data?.filter((a) => !a.archivedAt) ?? [];
  const archived = data?.filter((a) => a.archivedAt) ?? [];

  const row = (a: NonNullable<typeof data>[number]) => (
    <ListRow
      key={a.id}
      title={a.name}
      subtitle={ACCOUNT_TYPE_LABELS[a.type]}
      left={<Dot color={paletteColor(colors, a.colorIndex)} />}
      right={<Amount value={a.balance} />}
      onPress={() => router.push(`/accounts/${a.id}`)}
    />
  );

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={{ paddingVertical: spacing.lg }}>
      <Stack.Screen
        options={{ headerRight: () => <HeaderAdd label="Add account" onPress={() => router.push("/accounts/new")} /> }}
      />
      {error && <EmptyState title="Couldn't load accounts" body={error} />}
      {!data && !error && (
        <Skeleton label="Loading accounts">
          <RowsSkeleton rows={6} />
        </Skeleton>
      )}
      {active.length > 0 && <Group title="Active">{active.map(row)}</Group>}
      {archived.length > 0 && <Group title="Archived">{archived.map(row)}</Group>}
    </ScrollView>
  );
}
