import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import type { AccountWithBalance } from "@/application/account.service";
import { Button, Chip, Segmented } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { today as todayOf, type LocalDay } from "@/domain/dates";
import type { Category } from "@/domain/entities/category";
import type { Transaction, TransactionType } from "@/domain/entities/transaction";
import { formatMoney } from "@/domain/money";
import {
  evaluateAmount,
  hasOperator,
  minorToInput,
  pressKey,
  rankCategories,
  suggestAccount,
  suggestCategoryForNote,
  type HistoryItem,
} from "@/domain/quick-entry";
import { bumpLedger, messageOf, useLedgerQuery } from "@/features/ledger/ledger.store";
import { haptics } from "@/features/settings/haptics";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { paletteColor, radius, spacing, touchTarget, type, useColors } from "@/theme";

import { DateChips } from "../components/DateChips";
import { Keypad } from "../components/Keypad";

/** Chips shown before "More". */
const TOP_CATEGORIES = 6;

const TYPES = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
] as const;

type Data = {
  accounts: AccountWithBalance[];
  categories: Category[];
  history: HistoryItem[];
  existing: Transaction | null;
  today: LocalDay;
};

/** Add (no id) or edit (id) a transaction. Loads, then hands everything to the form. */
export function EntrySheet({ id }: { id?: string }) {
  const colors = useColors();
  const query = useLedgerQuery<Data>(async () => {
    const { accountService, categoryService, transactionService } = container();
    const today = todayOf();
    const [accounts, categories, history, existing] = await Promise.all([
      accountService.list({ includeArchived: true }),
      categoryService.list({ includeArchived: true }),
      transactionService.history(today),
      id ? transactionService.get(id) : Promise.resolve(null),
    ]);
    return { accounts, categories, history, existing, today };
  }, `entry:${id ?? "new"}`);

  // Later reloads only refresh props: the form's own state (what was typed) is kept.
  if (query.data) return <EntryForm data={query.data} />;
  return (
    <View style={[styles.root, { backgroundColor: colors.surface }]}>
      {query.error && <EmptyState title="Couldn't open this" body={query.error} />}
    </View>
  );
}

function EntryForm({ data }: { data: Data }) {
  const colors = useColors();
  const defaultAccountId = useSettingsStore((s) => s.settings.defaultAccountId);
  const { existing, history, today } = data;
  const editing = existing !== null;

  // Archived accounts and categories only appear when the edited transaction already uses them.
  const usable = <T extends { id: string; archivedAt: Date | null }>(items: T[], keep: (string | null | undefined)[]) =>
    items.filter((item) => !item.archivedAt || keep.includes(item.id));
  const accounts = usable(data.accounts, [existing?.accountId, existing?.toAccountId]);
  const activeAccountIds = accounts.filter((a) => !a.archivedAt).map((a) => a.id);
  const firstAccount = suggestAccount("", [], activeAccountIds, defaultAccountId);

  const [kind, setKind] = useState<TransactionType>(existing?.type ?? "expense");
  const [text, setText] = useState(existing ? minorToInput(existing.amount) : "");
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [accountId, setAccountId] = useState<string | null>(existing?.accountId ?? firstAccount);
  const [accountTouched, setAccountTouched] = useState(editing);
  const [toAccountId, setToAccountId] = useState<string | null>(
    existing?.toAccountId ?? activeAccountIds.find((a) => a !== (existing?.accountId ?? firstAccount)) ?? null,
  );
  const [date, setDate] = useState<LocalDay>(existing?.date ?? today);
  const [note, setNote] = useState(existing?.note ?? "");
  const [showNote, setShowNote] = useState(Boolean(existing?.note));
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const amount = evaluateAmount(text);
  const isTransfer = kind === "transfer";

  const categories = useMemo(() => {
    if (isTransfer) return [];
    const ofKind = usable(data.categories, [existing?.categoryId]).filter((c) => c.kind === kind);
    const ranked = rankCategories(ofKind.map((c) => c.id), history, new Date(), today);
    const byId = new Map(ofKind.map((c) => [c.id, c]));
    return ranked.map((cid) => byId.get(cid)!);
  }, [kind, data.categories, history, today, existing?.categoryId, isTransfer]);

  const suggestedId = !categoryId && note ? suggestCategoryForNote(note, kind, history) : null;
  const ordered = suggestedId
    ? [categories.find((c) => c.id === suggestedId)!, ...categories.filter((c) => c.id !== suggestedId)].filter(Boolean)
    : categories;
  let visible = showAll ? ordered : ordered.slice(0, TOP_CATEGORIES);
  if (categoryId && !visible.some((c) => c.id === categoryId)) {
    const selected = ordered.find((c) => c.id === categoryId);
    if (selected) visible = [selected, ...visible.slice(0, TOP_CATEGORIES - 1)];
  }

  const changeKind = (next: TransactionType) => {
    setKind(next);
    setCategoryId(null);
    setError(null);
    if (next === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setToAccountId(activeAccountIds.find((a) => a !== accountId) ?? null);
    }
  };

  const save = async (picked: { categoryId?: string | null; accountId?: string | null } = {}) => {
    const cid = picked.categoryId !== undefined ? picked.categoryId : categoryId;
    const aid = picked.accountId !== undefined ? picked.accountId : accountId;
    if (!amount) return setError(text ? "That amount doesn't add up to more than zero." : "Enter an amount first.");
    if (!isTransfer && !cid) return setError("Pick a category.");

    const input = isTransfer
      ? { type: kind, amount, accountId: aid, toAccountId, date, note }
      : { type: kind, amount, accountId: aid, categoryId: cid, date, note };

    setSaving(true);
    setError(null);
    try {
      const { transactionService } = container();
      const saved = existing ? await transactionService.update(existing.id, input) : await transactionService.create(input);
      bumpLedger();
      haptics.saved();
      router.back();
      if (existing) {
        showSnackbar("Saved");
      } else {
        const what = isTransfer
          ? `moved to ${data.accounts.find((a) => a.id === toAccountId)?.name ?? "account"}`
          : (data.categories.find((c) => c.id === cid)?.name ?? "");
        showSnackbar(`${formatMoney(amount)} · ${what}`, {
          label: "Undo",
          onPress: () =>
            transactionService
              .delete(saved.id)
              .then(bumpLedger)
              .catch((e: unknown) => showSnackbar(messageOf(e))),
        });
      }
    } catch (e) {
      setError(messageOf(e));
      setSaving(false);
    }
  };

  const pickCategory = (cid: string) => {
    setCategoryId(cid);
    setError(null);
    if (editing) return;
    // New entry: follow the account usually used with this category, then save right away.
    const aid = accountTouched ? accountId : suggestAccount(cid, history, activeAccountIds, defaultAccountId);
    setAccountId(aid);
    if (amount) void save({ categoryId: cid, accountId: aid });
  };

  const remove = async () => {
    if (!existing) return;
    try {
      const { transactionService } = container();
      const deleted = await transactionService.delete(existing.id);
      bumpLedger();
      haptics.deleted();
      router.back();
      showSnackbar(`Deleted ${formatMoney(deleted.amount)}`, {
        label: "Undo",
        onPress: () =>
          transactionService
            .restore(deleted)
            .then(bumpLedger)
            .catch((e: unknown) => showSnackbar(messageOf(e))),
      });
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const accountChips = (selected: string | null, onPick: (id: string) => void, exclude?: string | null) =>
    accounts
      .filter((a) => a.id !== exclude)
      .map((a) => (
        <Chip key={a.id} label={a.name} color={paletteColor(colors, a.colorIndex)} selected={a.id === selected} onPress={() => onPick(a.id)} />
      ));

  return (
    <View style={[styles.root, { backgroundColor: colors.surface }]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Segmented options={TYPES} value={kind} onChange={changeKind} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={styles.close}>
          <Icon name="close" color={colors.inkMuted} />
        </Pressable>
      </View>

      <View style={styles.amountBox} accessible accessibilityLabel={amount ? `Amount ${formatMoney(amount)}` : "No amount yet"}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[type.balance, styles.amount, { color: text ? colors.ink : colors.inkMuted }]}>
          {text ? `₹${text.replace(/-/g, "−")}` : "₹0"}
        </Text>
        {hasOperator(text) && (
          <Text style={[type.title, { color: colors.inkMuted }]}>= {amount ? formatMoney(amount) : "—"}</Text>
        )}
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {error && (
          <Text accessibilityLiveRegion="polite" style={[type.body, { color: colors.danger }]}>
            {error}
          </Text>
        )}

        {!isTransfer && (
          <View style={styles.section}>
            <Text style={[type.label, { color: colors.inkMuted }]}>
              {suggestedId ? "Category · first one matches your note" : "Category"}
            </Text>
            <View style={styles.wrap}>
              {visible.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  color={paletteColor(colors, c.colorIndex)}
                  selected={c.id === categoryId}
                  hint={editing ? undefined : "Saves the transaction"}
                  onPress={() => pickCategory(c.id)}
                />
              ))}
              {ordered.length > TOP_CATEGORIES && (
                <Chip label={showAll ? "Less" : "More…"} onPress={() => setShowAll(!showAll)} />
              )}
            </View>
          </View>
        )}

        <View style={styles.section}>
          <Text style={[type.label, { color: colors.inkMuted }]}>
            {kind === "income" ? "Into" : isTransfer ? "From" : "Paid from"}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hrow}>
            {accountChips(accountId, (a) => {
              setAccountId(a);
              setAccountTouched(true);
              if (a === toAccountId) setToAccountId(activeAccountIds.find((x) => x !== a) ?? null);
            })}
          </ScrollView>
        </View>

        {isTransfer && (
          <View style={styles.section}>
            <Text style={[type.label, { color: colors.inkMuted }]}>To</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hrow}>
              {accountChips(toAccountId, setToAccountId, accountId)}
            </ScrollView>
            {accounts.length < 2 && (
              <Text style={[type.label, { color: colors.inkMuted }]}>Add a second account in Settings to move money.</Text>
            )}
          </View>
        )}

        <View style={styles.section}>
          <DateChips value={date} today={today} onChange={setDate} />
        </View>

        {showNote ? (
          <TextInput
            accessibilityLabel="Note"
            placeholder="Note (e.g. Swiggy, rent, metro)"
            placeholderTextColor={colors.inkMuted}
            value={note}
            onChangeText={setNote}
            maxLength={200}
            autoFocus={!editing}
            style={[type.body, styles.note, { color: colors.ink, borderColor: colors.line }]}
          />
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setShowNote(true)} style={styles.addNote}>
            <Text style={[type.label, { color: colors.accent }]}>+ Add note</Text>
          </Pressable>
        )}

        {editing && (
          <View style={styles.section}>
            <Button label="Delete transaction" variant="danger" icon="delete" onPress={remove} />
          </View>
        )}
      </ScrollView>

      <Keypad
        onKey={(k) => {
          setText((t) => pressKey(t, k));
          setError(null);
        }}
        onSave={() => void save()}
        saveLabel={editing ? "Save" : isTransfer ? "Move" : "Save"}
        saving={saving}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  close: { width: touchTarget, height: touchTarget, alignItems: "center", justifyContent: "center" },
  amountBox: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  amount: { fontSize: 44, lineHeight: 52 },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.lg },
  section: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  hrow: { gap: spacing.sm },
  note: { minHeight: touchTarget, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  addNote: { minHeight: touchTarget, justifyContent: "center", alignSelf: "flex-start" },
});
