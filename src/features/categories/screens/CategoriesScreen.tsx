import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Segmented } from "@/components/controls";
import { container } from "@/di/container";
import type { CategoryKind } from "@/domain/entities/category";
import { useFreshData, useLedgerQuery } from "@/features/ledger/ledger.store";
import { ArchivableList } from "@/features/shared/ArchivableList";
import { CATEGORY_KIND_OPTIONS } from "@/features/shared/options";
import { spacing } from "@/theme";

export function CategoriesScreen() {
  const [kind, setKind] = useState<CategoryKind>("expense");
  const query = useLedgerQuery(() => container().categoryService.list({ kind, includeArchived: true }), `categories:${kind}`);
  return (
    <ArchivableList
      items={useFreshData(query)}
      error={query.error}
      noun="categories"
      immediateSkeleton
      addLabel="Add category"
      onAdd={() => router.push({ pathname: "/categories/[id]", params: { id: "new", kind } })}
      onOpen={(c) => router.push(`/categories/${c.id}`)}
      top={
        <View style={styles.segment}>
          <Segmented options={CATEGORY_KIND_OPTIONS} value={kind} onChange={setKind} />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  segment: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
});
