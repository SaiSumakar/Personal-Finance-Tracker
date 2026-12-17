import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { Button, Dot, Group, ListRow, TextField } from "@/components/controls";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import type { Category } from "@/domain/entities/category";
import { parseMoney } from "@/domain/money";
import { minorToInput } from "@/domain/quick-entry";
import { bumpLedger, messageOf, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { paletteColor, radius, spacing, touchTarget, type, useColors } from "@/theme";

export function BudgetsScreen() {
  const colors = useColors();
  const { data, error } = useLedgerQuery(async () => {
    const { budgetService, categoryService } = container();
    const [budgets, categories] = await Promise.all([budgetService.list(), categoryService.list({ kind: "expense" })]);
    return { byCategory: new Map(budgets.map((b) => [b.categoryId, b.amount])), categories };
  }, "budgets");
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <CycleStart />
      {error && <Text style={[type.body, { color: colors.danger }]}>{error}</Text>}
      {data && (
        <>
          <View style={styles.block}>
            <Text style={[type.title, { color: colors.ink }]}>Monthly budget</Text>
            <Text style={[type.label, { color: colors.inkMuted }]}>
              Home uses it to show what you can spend each day and whether you are on pace.
            </Text>
            <BudgetEditor categoryId={null} current={data.byCategory.get(null) ?? null} />
          </View>

          <Group title="Per category (optional)">
            {data.categories.map((c) =>
              editing === c.id ? (
                <View key={c.id} style={[styles.inline, { backgroundColor: colors.surface }]}>
                  <Text style={[type.body, { color: colors.ink }]}>{c.name}</Text>
                  <BudgetEditor categoryId={c.id} current={data.byCategory.get(c.id) ?? null} onDone={() => setEditing(null)} />
                </View>
              ) : (
                <CategoryRow key={c.id} category={c} amount={data.byCategory.get(c.id) ?? null} onPress={() => setEditing(c.id)} />
              ),
            )}
          </Group>
        </>
      )}
    </ScrollView>
  );
}

function CategoryRow({ category, amount, onPress }: { category: Category; amount: number | null; onPress: () => void }) {
  const colors = useColors();
  return (
    <ListRow
      title={category.name}
      left={<Dot color={paletteColor(colors, category.colorIndex)} />}
      right={amount ? <Amount value={amount} /> : <Text style={[type.label, { color: colors.inkMuted }]}>No budget</Text>}
      onPress={onPress}
    />
  );
}

function BudgetEditor({ categoryId, current, onDone }: { categoryId: string | null; current: number | null; onDone?: () => void }) {
  const [text, setText] = useState(current ? minorToInput(current) : "");
  const [error, setError] = useState<string | undefined>();

  const apply = async (amount: number | null) => {
    try {
      await container().budgetService.set(categoryId, amount);
      bumpLedger();
      showSnackbar(amount === null ? "Budget removed" : "Budget saved");
      onDone?.();
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const save = () => {
    const amount = parseMoney(text);
    if (!amount) return setError("Enter an amount like 30000.");
    void apply(amount);
  };

  return (
    <View style={styles.editor}>
      <TextField
        label="Amount per month"
        value={text}
        onChangeText={(t) => {
          setText(t);
          setError(undefined);
        }}
        keyboardType="decimal-pad"
        placeholder="e.g. 30000"
        error={error}
        autoFocus={categoryId !== null}
      />
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label="Save" onPress={save} />
        </View>
        {(current !== null || onDone) && (
          <View style={styles.flex}>
            <Button label={current !== null ? "Remove" : "Cancel"} variant="outline" onPress={() => (current !== null ? void apply(null) : onDone?.())} />
          </View>
        )}
      </View>
    </View>
  );
}

/** Which day of the month the budget cycle starts (salary day). */
function CycleStart() {
  const colors = useColors();
  const day = useSettingsStore((s) => s.settings.cycleStartDay);
  const update = useSettingsStore((s) => s.update);
  const change = (next: number) => {
    if (next < 1 || next > 28) return;
    update({ cycleStartDay: next })
      .then(bumpLedger)
      .catch((e: unknown) => showSnackbar(messageOf(e)));
  };

  const step = (label: string, delta: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => change(day + delta)}
      style={[styles.step, { borderColor: colors.line, backgroundColor: colors.surface }]}
    >
      <Text style={[type.title, { color: colors.ink }]}>{delta < 0 ? "−" : "+"}</Text>
    </Pressable>
  );

  return (
    <View style={styles.block}>
      <Text style={[type.title, { color: colors.ink }]}>Month starts on</Text>
      <Text style={[type.label, { color: colors.inkMuted }]}>
        Set it to your salary day to track budgets from payday to payday.
      </Text>
      <View style={styles.stepper} accessible accessibilityLabel={`Day ${day} of the month`} accessibilityRole="adjustable"
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => change(day + (e.nativeEvent.actionName === "increment" ? 1 : -1))}
      >
        {step("Earlier day", -1)}
        <Text style={[type.title, styles.day, { color: colors.ink }]}>Day {day}</Text>
        {step("Later day", 1)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingVertical: spacing.lg, gap: spacing.lg },
  block: { marginHorizontal: spacing.lg, gap: spacing.sm },
  inline: { padding: spacing.lg, gap: spacing.sm },
  editor: { gap: spacing.sm },
  actions: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
  stepper: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  step: { width: touchTarget, height: touchTarget, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  day: { minWidth: 72, textAlign: "center" },
});
