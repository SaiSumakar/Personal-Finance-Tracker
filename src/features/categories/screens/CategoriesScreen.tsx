import { router, Stack } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { Dot, Group, ListRow, Segmented } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { HeaderAdd } from "@/components/HeaderAdd";
import { container } from "@/di/container";
import type { CategoryKind } from "@/domain/entities/category";
import { RowsSkeleton, Skeleton } from "@/components/Skeleton";
import { useFreshData, useLedgerQuery } from "@/features/ledger/ledger.store";
import { paletteColor, spacing, useColors } from "@/theme";

export const KIND_OPTIONS = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
] as const;

export function CategoriesScreen() {
  const colors = useColors();
  const [kind, setKind] = useState<CategoryKind>("expense");
  const query = useLedgerQuery(() => container().categoryService.list({ kind, includeArchived: true }), `categories:${kind}`);
  const data = useFreshData(query);
  const error = query.error;
  const active = data?.filter((c) => !c.archivedAt) ?? [];
  const archived = data?.filter((c) => c.archivedAt) ?? [];

  const row = (c: NonNullable<typeof data>[number]) => (
    <ListRow
      key={c.id}
      title={c.name}
      left={<Dot color={paletteColor(colors, c.colorIndex)} />}
      onPress={() => router.push(`/categories/${c.id}`)}
    />
  );

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={{ paddingVertical: spacing.lg }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAdd label="Add category" onPress={() => router.push({ pathname: "/categories/[id]", params: { id: "new", kind } })} />
          ),
        }}
      />
      <View style={styles.segment}>
        <Segmented options={KIND_OPTIONS} value={kind} onChange={setKind} />
      </View>
      {error && <EmptyState title="Couldn't load categories" body={error} />}
      {!data && !error && (
        <Skeleton label="Loading categories" immediate>
          <RowsSkeleton rows={6} />
        </Skeleton>
      )}
      {active.length > 0 && <Group>{active.map(row)}</Group>}
      {archived.length > 0 && <Group title="Archived">{archived.map(row)}</Group>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  segment: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
});
