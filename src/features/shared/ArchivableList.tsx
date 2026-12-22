import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView } from "react-native";

import { Dot, Group, ListRow } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { HeaderAdd } from "@/components/HeaderAdd";
import { RowsSkeleton, Skeleton } from "@/components/Skeleton";
import { paletteColor, spacing, useColors } from "@/theme";

type Item = { id: string; name: string; colorIndex: number; archivedAt: Date | null };

/**
 * The Accounts and Categories lists: active items, then archived ones, each a colored row that
 * opens the item. A "+" in the header adds one; `top` sits above the list (e.g. a kind switch).
 */
export function ArchivableList<T extends Item>({
  items,
  error,
  noun,
  addLabel,
  onAdd,
  onOpen,
  subtitle,
  right,
  activeTitle,
  top,
  immediateSkeleton = false,
}: {
  items: T[] | undefined;
  error: string | null;
  /** Plural, for messages: "accounts". */
  noun: string;
  addLabel: string;
  onAdd: () => void;
  onOpen: (item: T) => void;
  subtitle?: (item: T) => string;
  right?: (item: T) => ReactNode;
  activeTitle?: string;
  top?: ReactNode;
  immediateSkeleton?: boolean;
}) {
  const colors = useColors();
  const active = items?.filter((i) => !i.archivedAt) ?? [];
  const archived = items?.filter((i) => i.archivedAt) ?? [];

  const row = (item: T) => (
    <ListRow
      key={item.id}
      title={item.name}
      subtitle={subtitle?.(item)}
      left={<Dot color={paletteColor(colors, item.colorIndex)} />}
      right={right?.(item)}
      onPress={() => onOpen(item)}
    />
  );

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={{ paddingVertical: spacing.lg }}>
      <Stack.Screen options={{ headerRight: () => <HeaderAdd label={addLabel} onPress={onAdd} /> }} />
      {top}
      {error && <EmptyState title={`Couldn't load ${noun}`} body={error} />}
      {!items && !error && (
        <Skeleton label={`Loading ${noun}`} immediate={immediateSkeleton}>
          <RowsSkeleton rows={6} />
        </Skeleton>
      )}
      {active.length > 0 && <Group title={activeTitle}>{active.map(row)}</Group>}
      {archived.length > 0 && <Group title="Archived">{archived.map(row)}</Group>}
    </ScrollView>
  );
}
