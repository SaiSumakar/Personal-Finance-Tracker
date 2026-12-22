import { Stack } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";

import { useMoney } from "@/components/Amount";
import { ColorPicker } from "@/components/ColorPicker";
import { Button, Chip, Field, Segmented, TextField } from "@/components/controls";
import { container } from "@/di/container";
import { UNRECORDED_ID } from "@/domain/catch-up";
import type { Category, CategoryKind } from "@/domain/entities/category";
import { useLedgerQuery } from "@/features/ledger/ledger.store";
import { ArchiveButton, confirmDelete, FormSkeleton, useFormAction } from "@/features/shared/form";
import { CATEGORY_KIND_OPTIONS } from "@/features/shared/options";
import { paletteColor, spacing, type, useColors } from "@/theme";

import { mergeMessage } from "../merge-warning";

/** Create (`id` = "new") or edit a category; merge it into another. */
export function CategoryFormScreen({ id, kind }: { id: string; kind?: CategoryKind }) {
  const isNew = id === "new";
  const { data } = useLedgerQuery(async () => {
    const { categoryService, budgetService } = container();
    const category = isNew ? null : await categoryService.get(id);
    // Nothing can be merged into Unrecorded, and Unrecorded can't be merged away.
    const siblings =
      category && category.id !== UNRECORDED_ID ? (await categoryService.list({ kind: category.kind })).filter((c) => c.id !== category.id && c.id !== UNRECORDED_ID) : [];
    const usage = category ? await categoryService.usage(id) : { transactions: 0, repeating: 0 };
    return { category, siblings, usage, budgets: await budgetService.byCategory(), canDelete: category ? await categoryService.canDelete(id) : false };
  }, `category:${id}`);

  if (!data) return <FormSkeleton />;
  return <CategoryForm {...data} initialKind={kind ?? "expense"} />;
}

type Usage = { transactions: number; repeating: number };
type FormProps = { category: Category | null; siblings: Category[]; usage: Usage; budgets: Map<string | null, number>; canDelete: boolean; initialKind: CategoryKind };

function CategoryForm({ category, siblings, usage, budgets, canDelete, initialKind }: FormProps) {
  const colors = useColors();
  const money = useMoney();
  const [name, setName] = useState(category?.name ?? "");
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? initialKind);
  const [colorIndex, setColorIndex] = useState(category?.colorIndex ?? 0);
  const [mergeInto, setMergeInto] = useState<Category | null>(null);
  const { run, errors, message } = useFormAction();
  const { categoryService } = container();
  const system = category?.id === UNRECORDED_ID;

  const save = () => {
    const input = { name, kind, colorIndex };
    void run(() => (category ? categoryService.update(category.id, input) : categoryService.create(input)), category ? "Category saved" : "Category added");
  };

  const merge = (from: Category, into: Category) =>
    Alert.alert(
      `Merge ${from.name} into ${into.name}?`,
      mergeMessage({ name: from.name, budget: budgets.get(from.id), usage }, { name: into.name, budget: budgets.get(into.id) }, money),
      [
        { text: "Cancel", style: "cancel", onPress: () => setMergeInto(null) },
        { text: "Merge", style: "destructive", onPress: () => void run(() => categoryService.merge(from.id, into.id), `Merged into ${into.name}`) },
      ],
    );

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: category ? category.name : "New category" }} />
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} maxLength={30} autoFocus={!category} />
      {/* Unrecorded keeps its kind; its name and colour are only how it looks. */}
      {!system && (
        <Field label="Used for">
          <Segmented options={CATEGORY_KIND_OPTIONS} value={kind} onChange={setKind} />
        </Field>
      )}
      <ColorPicker value={colorIndex} onChange={setColorIndex} />
      {message && <Text style={[type.body, { color: colors.danger }]}>{message}</Text>}
      <Button label={category ? "Save" : "Add category"} onPress={save} />

      {system && (
        <Text style={[type.label, { color: colors.inkMuted }]}>The balance check keeps money you couldn&apos;t place here, so this category always stays.</Text>
      )}
      {category && (!system || category.archivedAt) && (
        <>
          <ArchiveButton
            archived={!!category.archivedAt}
            noun="Category"
            run={run}
            setArchived={(archived) => categoryService.setArchived(category.id, archived)}
          />
          {siblings.length > 0 && (
            <Field label="Merge into another category">
              <View style={styles.wrap}>
                {siblings.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    color={paletteColor(colors, c.colorIndex)}
                    selected={mergeInto?.id === c.id}
                    onPress={() => {
                      setMergeInto(c);
                      merge(category, c);
                    }}
                  />
                ))}
              </View>
            </Field>
          )}
          {system ? null : canDelete ? (
            <Button
              label="Delete category"
              icon="delete"
              variant="danger"
              onPress={() => confirmDelete(category.name, () => void run(() => categoryService.delete(category.id), "Category deleted"))}
            />
          ) : (
            <Text style={[type.label, { color: colors.inkMuted }]}>
              This category has transactions or repeating payments. Merge it into another one, or archive it.
            </Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
