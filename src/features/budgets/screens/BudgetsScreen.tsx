import { format } from "date-fns";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/Amount";
import { DayOfMonthGrid } from "@/components/Calendar";
import { Sheet } from "@/components/Sheet";
import { CardSkeleton, RowsSkeleton, Skeleton } from "@/components/Skeleton";
import { Button, Dot, Group, ListRow, TextField } from "@/components/controls";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { addDays, cycleRange, fromLocalDay, today } from "@/domain/dates";
import type { Category } from "@/domain/entities/category";
import { amountError, minorToInput, parseMoney } from "@/domain/money";
import { bumpLedger, messageOf, notifyError, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { paletteColor, spacing, strong, type, useColors } from "@/theme";

export function BudgetsScreen() {
  const colors = useColors();
  const { data, error } = useLedgerQuery(async () => {
    const { budgetService, categoryService } = container();
    const [byCategory, categories] = await Promise.all([budgetService.byCategory(), categoryService.list({ kind: "expense", includeArchived: true })]);
    // An archived category stays listed only while it has a budget, so the budget can be seen and removed.
    return { byCategory, categories: categories.filter((c) => !c.archivedAt || byCategory.has(c.id)) };
  }, "budgets");
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <ScrollView style={{ backgroundColor: colors.ground }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <CycleStart />
      {error && <Text style={[type.body, styles.block, { color: colors.danger }]}>{error}</Text>}
      {!data && !error && (
        <Skeleton>
          <CardSkeleton lines={2} tall={48} />
          <RowsSkeleton rows={6} />
        </Skeleton>
      )}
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
      subtitle={category.archivedAt ? "Archived" : undefined}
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
    if (!amount) return setError(amountError(text, "Enter an amount like 30000."));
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

/** Which day of the month the budget cycle starts (salary day), picked from a calendar grid. */
function CycleStart() {
  const colors = useColors();
  const day = useSettingsStore((s) => s.settings.cycleStartDay);
  const update = useSettingsStore((s) => s.update);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(day);
  const cycle = cycleRange(today(), draft);
  const span = `${format(fromLocalDay(cycle.start), "d MMM")} – ${format(fromLocalDay(addDays(cycle.end, -1)), "d MMM")}`;

  const apply = () => {
    setOpen(false);
    if (draft === day) return;
    update({ cycleStartDay: draft })
      .then(bumpLedger)
      .catch(notifyError);
  };

  return (
    <>
      <Group>
        <ListRow
          title="Month starts on"
          subtitle="Set it to your salary day to track budgets from payday to payday."
          right={<Text style={[type.body, strong, { color: colors.ink }]}>{day === 1 ? "1st" : `Day ${day}`}</Text>}
          onPress={() => {
            setDraft(day);
            setOpen(true);
          }}
        />
      </Group>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Month starts on"
        footer={<Button label={`Start on day ${draft}`} onPress={apply} />}
      >
        <DayOfMonthGrid value={draft} onChange={setDraft} />
        <Text style={[type.label, { color: colors.inkMuted }]}>
          {`This budget month would run ${span}. Days 29 to 31 aren't offered so every month has the day.`}
        </Text>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  body: { paddingVertical: spacing.lg },
  block: { marginHorizontal: spacing.lg, marginBottom: spacing.xl, gap: spacing.sm },
  inline: { padding: spacing.lg, gap: spacing.sm },
  editor: { gap: spacing.sm },
  actions: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
});
