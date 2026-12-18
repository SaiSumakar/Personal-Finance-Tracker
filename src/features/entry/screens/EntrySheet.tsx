import { format } from "date-fns";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import type { AccountWithBalance } from "@/application/account.service";
import { Amount } from "@/components/Amount";
import { Calendar } from "@/components/Calendar";
import { Button, Chip, IconButton, Segmented } from "@/components/controls";
import { Icon, type IconName } from "@/components/Icon";
import { PickerSheet } from "@/components/PickerSheet";
import { Sheet } from "@/components/Sheet";
import { Bone, Skeleton } from "@/components/Skeleton";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { addDays, fromLocalDay, today as todayOf, type LocalDay } from "@/domain/dates";
import type { Category } from "@/domain/entities/category";
import type { Transaction, TransactionType } from "@/domain/entities/transaction";
import { formatMoney, parseMoney } from "@/domain/money";
import { cleanAmountInput, minorToInput, rankCategories, suggestAccount, suggestCategoryForNote, type HistoryItem } from "@/domain/quick-entry";
import { bumpLedger, messageOf, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { paletteColor, radius, spacing, tabular, type, useColors } from "@/theme";

/** Category chips shown before "More". */
const TOP_CATEGORIES = 5;

const TYPES = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
] as const;

const SAVE_LABEL: Record<TransactionType, string> = { expense: "Save expense", income: "Save income", transfer: "Move money" };

type Data = {
  accounts: AccountWithBalance[];
  categories: Category[];
  history: HistoryItem[];
  existing: Transaction | null;
  today: LocalDay;
};

function dayText(day: LocalDay, today: LocalDay): string {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  return format(fromLocalDay(day), day.slice(0, 4) === today.slice(0, 4) ? "EEE, d MMM" : "d MMM yyyy");
}

/** Add (no id) or edit (id) a transaction, in a sheet drawn over the current screen. */
export function EntrySheet({ id }: { id?: string }) {
  const colors = useColors();
  const [open, setOpen] = useState(true);
  const close = useCallback(() => setOpen(false), []);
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

  // Later reloads only refresh props: what was typed is kept.
  if (query.data) return <EntryForm data={query.data} open={open} close={close} />;
  return (
    <LoadingSheet open={open} close={close}>
      {query.error ? (
        <Text style={[type.body, { color: colors.danger }]}>{query.error}</Text>
      ) : (
        <Skeleton>
          <View style={styles.loading}>
            <Bone height={40} round />
            <Bone width="50%" height={52} />
            <Bone height={40} />
            <Bone height={120} />
          </View>
        </Skeleton>
      )}
    </LoadingSheet>
  );
}

/** The sheet only appears if loading is slow; a fast load goes straight to the form. */
function LoadingSheet({ open, close, children }: { open: boolean; close: () => void; children: ReactNode }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 150);
    return () => clearTimeout(timer);
  }, []);
  if (!slow) return null;
  return (
    <Sheet inline open={open} onClose={close} onClosed={router.back} title="Transaction">
      {children}
    </Sheet>
  );
}

function EntryForm({ data, open, close }: { data: Data; open: boolean; close: () => void }) {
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
  const [showAll, setShowAll] = useState(false);
  const [picker, setPicker] = useState<"from" | "to" | "date" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Blocks a second save from a quick double tap, before `saving` has re-rendered.
  const busy = useRef(false);

  const amountInput = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (editing) return;
    // autoFocus fires before the sheet has risen; focus once it is up.
    const timer = setTimeout(() => amountInput.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, [editing]);

  const amount = parseMoney(text);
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

  const accountName = (aid: string | null) => accounts.find((a) => a.id === aid)?.name ?? "Pick an account";

  const changeKind = (next: TransactionType) => {
    setKind(next);
    setCategoryId(null);
    setError(null);
    if (next === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setToAccountId(activeAccountIds.find((a) => a !== accountId) ?? null);
    }
  };

  const pickCategory = (cid: string) => {
    // The amount is in by now: lower the keyboard so account, date and note come into view.
    if (amount) Keyboard.dismiss();
    setCategoryId(cid);
    setError(null);
    // A new entry follows the account usually used with this category, unless one was chosen.
    if (!accountTouched) setAccountId(suggestAccount(cid, history, activeAccountIds, defaultAccountId));
  };

  const openPicker = (which: "from" | "to" | "date") => {
    Keyboard.dismiss();
    setPicker(which);
  };

  const save = async () => {
    if (busy.current) return;
    if (!amount) return setError(text ? "Enter an amount more than zero." : "Enter an amount first.");
    if (!isTransfer && !categoryId) return setError("Pick a category.");

    const input = isTransfer
      ? { type: kind, amount, accountId, toAccountId, date, note }
      : { type: kind, amount, accountId, categoryId, date, note };

    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const { transactionService } = container();
      const saved = existing ? await transactionService.update(existing.id, input) : await transactionService.create(input);
      bumpLedger();
      Keyboard.dismiss();
      close();
      if (existing) {
        showSnackbar("Saved");
      } else {
        const what = isTransfer
          ? `moved to ${accountName(toAccountId)}`
          : (data.categories.find((c) => c.id === categoryId)?.name ?? "");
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
      busy.current = false;
      setError(messageOf(e));
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!existing || busy.current) return;
    busy.current = true;
    try {
      const { transactionService } = container();
      const deleted = await transactionService.delete(existing.id);
      bumpLedger();
      close();
      showSnackbar(`Deleted ${formatMoney(deleted.amount)}`, {
        label: "Undo",
        onPress: () =>
          transactionService
            .restore(deleted)
            .then(bumpLedger)
            .catch((e: unknown) => showSnackbar(messageOf(e))),
      });
    } catch (e) {
      busy.current = false;
      setError(messageOf(e));
    }
  };

  const accountItems = (exclude?: string | null) =>
    accounts
      .filter((a) => a.id !== exclude)
      .map((a) => ({
        id: a.id,
        label: a.name,
        color: paletteColor(colors, a.colorIndex),
        detail: <Amount value={a.balance} role="label" color={colors.inkMuted} />,
      }));

  return (
    <>
      <Sheet
        inline
        open={open}
        onClose={close}
        onClosed={router.back}
        title={editing ? "Edit transaction" : "New transaction"}
        headerRight={
          <>
            {editing && <IconButton icon="delete" label="Delete transaction" color={colors.danger} onPress={() => void remove()} />}
            <IconButton icon="close" label="Close" onPress={close} />
          </>
        }
        footer={
          <View style={styles.footer}>
            {error && (
              <Text accessibilityLiveRegion="polite" style={[type.label, { color: colors.danger }]}>
                {error}
              </Text>
            )}
            <Button label={editing ? "Save changes" : SAVE_LABEL[kind]} onPress={() => void save()} busy={saving} />
          </View>
        }
      >
        <Segmented options={TYPES} value={kind} onChange={changeKind} />

        <Pressable accessible={false} onPress={() => amountInput.current?.focus()} style={styles.amountRow}>
          <Text style={[styles.currency, { color: text ? colors.ink : colors.inkMuted }]}>₹</Text>
          <TextInput
            ref={amountInput}
            accessibilityLabel="Amount"
            value={text}
            onChangeText={(t) => {
              setText(cleanAmountInput(t));
              setError(null);
            }}
            placeholder="0"
            placeholderTextColor={colors.inkMuted}
            keyboardType="decimal-pad"
            inputMode="decimal"
            returnKeyType="done"
            selectionColor={colors.accent}
            cursorColor={colors.accent}
            style={[styles.amount, tabular, { color: colors.ink }]}
          />
        </Pressable>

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
                  onPress={() => pickCategory(c.id)}
                />
              ))}
              {ordered.length > TOP_CATEGORIES && (
                <Chip label={showAll ? "Fewer" : `${ordered.length - TOP_CATEGORIES} more`} onPress={() => setShowAll(!showAll)} />
              )}
            </View>
          </View>
        )}

        <View style={[styles.details, { backgroundColor: colors.track }]}>
          <DetailRow
            icon="wallet"
            label={kind === "income" ? "Into" : isTransfer ? "From" : "Paid from"}
            value={accountName(accountId)}
            onPress={() => openPicker("from")}
          />
          {isTransfer && (
            <>
              <Divider />
              <DetailRow
                icon="transfer"
                label="To"
                value={accounts.length < 2 ? "Add a second account in Settings" : accountName(toAccountId)}
                onPress={() => openPicker("to")}
              />
            </>
          )}
          <Divider />
          <DetailRow icon="calendar" label="Date" value={dayText(date, today)} onPress={() => openPicker("date")} />
          <Divider />
          <View style={styles.detail}>
            <Icon name="note" color={colors.inkMuted} size={20} />
            <TextInput
              accessibilityLabel="Note"
              placeholder="Add a note"
              placeholderTextColor={colors.inkMuted}
              value={note}
              onChangeText={setNote}
              maxLength={200}
              returnKeyType="done"
              selectionColor={colors.accent}
              cursorColor={colors.accent}
              style={[type.body, styles.noteInput, { color: colors.ink }]}
            />
          </View>
        </View>
      </Sheet>

      <PickerSheet
        open={picker === "from"}
        title={kind === "income" ? "Into which account?" : "From which account?"}
        items={accountItems()}
        selectedId={accountId}
        onPick={(a) => {
          setAccountId(a);
          setAccountTouched(true);
          if (a === toAccountId) setToAccountId(activeAccountIds.find((x) => x !== a) ?? null);
        }}
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        open={picker === "to"}
        title="To which account?"
        items={accountItems(accountId)}
        selectedId={toAccountId}
        onPick={setToAccountId}
        onClose={() => setPicker(null)}
      />
      <Sheet open={picker === "date"} onClose={() => setPicker(null)} title="Date">
        <View style={styles.quickDays}>
          {[today, addDays(today, -1)].map((d) => (
            <Chip
              key={d}
              label={dayText(d, today)}
              selected={date === d}
              onPress={() => {
                setDate(d);
                setPicker(null);
              }}
            />
          ))}
        </View>
        <Calendar
          value={date}
          max={today}
          onChange={(d) => {
            setDate(d);
            setPicker(null);
          }}
        />
      </Sheet>
    </>
  );
}

function DetailRow({ icon, label, value, onPress }: { icon: IconName; label: string; value: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      android_ripple={{ color: colors.track }}
      onPress={onPress}
      style={styles.detail}
    >
      <Icon name={icon} color={colors.inkMuted} size={20} />
      <Text style={[type.body, { color: colors.inkMuted }]}>{label}</Text>
      <Text numberOfLines={1} style={[type.body, styles.detailValue, { color: colors.ink }]}>
        {value}
      </Text>
      <Icon name="chevron" color={colors.inkMuted} size={18} />
    </Pressable>
  );
}

function Divider() {
  const colors = useColors();
  return <View style={[styles.divider, { backgroundColor: colors.line }]} />;
}

const styles = StyleSheet.create({
  loading: { gap: spacing.lg },
  amountRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, paddingVertical: spacing.sm },
  currency: { fontSize: 32, lineHeight: 40, fontWeight: "500" },
  amount: { fontSize: 48, lineHeight: 56, fontWeight: "700", minWidth: 48, paddingVertical: 0, textAlign: "center" },
  section: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  details: { borderRadius: radius.xl, overflow: "hidden" },
  detail: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg },
  detailValue: { flex: 1, textAlign: "right", fontWeight: "500" },
  noteInput: { flex: 1, minHeight: 52, paddingVertical: 0, paddingHorizontal: 0 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: spacing.lg + 20 + spacing.md },
  footer: { gap: spacing.sm },
  quickDays: { flexDirection: "row", gap: spacing.sm },
});
