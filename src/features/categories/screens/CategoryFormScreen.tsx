import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";

import { ValidationError } from "@/application/errors";
import { ColorPicker } from "@/components/ColorPicker";
import { Button, Chip, Segmented, TextField } from "@/components/controls";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import type { Category, CategoryKind } from "@/domain/entities/category";
import { Bone, Skeleton } from "@/components/Skeleton";
import { bumpLedger, messageOf, useLedgerQuery } from "@/features/ledger/ledger.store";
import { paletteColor, spacing, type, useColors } from "@/theme";

import { KIND_OPTIONS } from "./CategoriesScreen";

/** Create (`id` = "new") or edit a category; merge it into another. */
export function CategoryFormScreen({ id, kind }: { id: string; kind?: CategoryKind }) {
  const isNew = id === "new";
  const { data } = useLedgerQuery(async () => {
    const { categoryService } = container();
    const category = isNew ? null : await categoryService.get(id);
    const siblings = category ? (await categoryService.list({ kind: category.kind })).filter((c) => c.id !== category.id) : [];
    return { category, siblings, canDelete: category ? await categoryService.canDelete(id) : false };
  }, `category:${id}`);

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
  return <CategoryForm {...data} initialKind={kind ?? "expense"} />;
}

type FormProps = { category: Category | null; siblings: Category[]; canDelete: boolean; initialKind: CategoryKind };

function CategoryForm({ category, siblings, canDelete, initialKind }: FormProps) {
  const colors = useColors();
  const [name, setName] = useState(category?.name ?? "");
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? initialKind);
  const [colorIndex, setColorIndex] = useState(category?.colorIndex ?? 0);
  const [mergeInto, setMergeInto] = useState<Category | null>(null);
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

  const { categoryService } = container();
  const save = () => {
    const input = { name, kind, colorIndex };
    void run(() => (category ? categoryService.update(category.id, input) : categoryService.create(input)), category ? "Category saved" : "Category added");
  };

  const merge = (into: Category) =>
    Alert.alert(
      `Merge ${category!.name} into ${into.name}?`,
      `Every ${category!.name} transaction moves to ${into.name}, and ${category!.name} is removed. This can't be undone.`,
      [
        { text: "Cancel", style: "cancel", onPress: () => setMergeInto(null) },
        { text: "Merge", style: "destructive", onPress: () => void run(() => categoryService.merge(category!.id, into.id), `Merged into ${into.name}`) },
      ],
    );

  const remove = () =>
    Alert.alert(`Delete ${category!.name}?`, "This can't be undone. It has no transactions, so no history is lost.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void run(() => categoryService.delete(category!.id), "Category deleted") },
    ]);

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: category ? category.name : "New category" }} />
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} maxLength={30} autoFocus={!category} />
      <View style={styles.field}>
        <Text style={[type.label, { color: colors.inkMuted }]}>Used for</Text>
        <Segmented options={KIND_OPTIONS} value={kind} onChange={setKind} />
      </View>
      <ColorPicker value={colorIndex} onChange={setColorIndex} />
      {message && <Text style={[type.body, { color: colors.danger }]}>{message}</Text>}
      <Button label={category ? "Save" : "Add category"} onPress={save} />

      {category && (
        <>
          <Button
            label={category.archivedAt ? "Unarchive" : "Archive"}
            icon={category.archivedAt ? "unarchive" : "archive"}
            variant="outline"
            onPress={() =>
              void run(
                () => categoryService.setArchived(category.id, !category.archivedAt),
                category.archivedAt ? "Category unarchived" : "Category archived. Its history stays.",
              )
            }
          />
          {siblings.length > 0 && (
            <View style={styles.field}>
              <Text style={[type.label, { color: colors.inkMuted }]}>Merge into another category</Text>
              <View style={styles.wrap}>
                {siblings.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    color={paletteColor(colors, c.colorIndex)}
                    selected={mergeInto?.id === c.id}
                    onPress={() => {
                      setMergeInto(c);
                      merge(c);
                    }}
                  />
                ))}
              </View>
            </View>
          )}
          {canDelete ? (
            <Button label="Delete category" icon="delete" variant="danger" onPress={remove} />
          ) : (
            <Text style={[type.label, { color: colors.inkMuted }]}>
              This category has transactions. Merge it into another one, or archive it.
            </Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
  field: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
