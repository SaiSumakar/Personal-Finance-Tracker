import { format } from "date-fns";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native";
import { LayoutAnimationConfig } from "react-native-reanimated";

import type { AccountWithBalance } from "@/application/account.service";
import { ArchivedError } from "@/application/errors";
import { Amount, useMoney } from "@/components/Amount";
import { AmountInput } from "@/components/AmountInput";
import { Calendar } from "@/components/Calendar";
import { Button, Chip, Field, IconButton, ListRow, Segmented, useInputColors } from "@/components/controls";
import { Reflow } from "@/components/motion";
import { DetailDivider, DetailRow } from "@/components/DetailRow";
import { Icon } from "@/components/Icon";
import { PickerSheet } from "@/components/PickerSheet";
import { Sheet } from "@/components/Sheet";
import { Bone, Skeleton } from "@/components/Skeleton";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { unrecordedFor, UNRECORDED_ID } from "@/domain/catch-up";
import { addDays, dayLabel, fromLocalDay, today as todayOf, type LocalDay } from "@/domain/dates";
import type { Category } from "@/domain/entities/category";
import type { RepeatingPayment } from "@/domain/entities/repeating";
import type { Transaction, TransactionType } from "@/domain/entities/transaction";
import { amountError, formatMoney, minorToInput, parseMoney } from "@/domain/money";
import { matchEntry, nextAfter, repeatLabel, type Link } from "@/domain/repeating";
import { shortBy, topUpAmounts, topUpSource } from "@/domain/top-up";
import { rankCategories, suggestAccount, suggestCategoryForNote, type HistoryItem } from "@/domain/quick-entry";
import { confirmAddedAll, deleteWithUndo } from "@/features/activity/transaction-actions";
import { confirmTaken } from "@/features/catch-up/confirm-taken";
import { bumpLedger, messageOf, notifyError, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useRefs, withoutArchived } from "@/features/ledger/use-refs";
import { RepeatSheet, type Rhythm } from "@/features/repeating/components/RepeatSheet";
import { askUnarchive } from "@/features/shared/unarchive";
import { TRANSACTION_TYPE_OPTIONS } from "@/features/shared/options";
import { paletteColor, radius, spacing, type, useColors } from "@/theme";

import { TopUpQuestion } from "../components/TopUpQuestion";

/** Category chips shown before "More". */
const TOP_CATEGORIES = 5;

const SAVE_LABEL: Record<TransactionType, string> = { expense: "Save expense", income: "Save income", transfer: "Move money" };

type Data = {
  accounts: AccountWithBalance[];
  categories: Category[];
  history: HistoryItem[];
  existing: Transaction | null;
  unrecorded: Transaction[];
  /** Every transfer, newest first: what top-ups are guessed from. */
  transfers: Transaction[];
  tracked: { payments: RepeatingPayment[]; links: Link[] };
  today: LocalDay;
};

/** Add (no id) or edit (id) a transaction, in a sheet drawn over the current screen. */
/** A transfer to start from, e.g. moving an account's money out before archiving it. Minor units. */
export type TransferStart = { from?: string; to?: string; amount: number };

export function EntrySheet({ id, start }: { id?: string; start?: TransferStart }) {
  const colors = useColors();
  const [open, setOpen] = useState(true);
  const close = useCallback(() => setOpen(false), []);
  const refs = useRefs();
  const query = useLedgerQuery(async () => {
    const { transactionService, repeatingService } = container();
    const today = todayOf();
    const [history, existing, unrecorded, transfers, tracked] = await Promise.all([
      transactionService.history(today),
      id ? transactionService.get(id) : Promise.resolve(null),
      transactionService.unrecorded(),
      transactionService.list({ types: ["transfer"] }),
      repeatingService.tracked(),
    ]);
    return { history, existing, unrecorded, transfers, tracked, today };
  }, `entry:${id ?? "new"}`);

  // Later reloads only refresh props: what was typed is kept.
  if (query.data && refs.data) {
    const data: Data = { ...query.data, accounts: refs.data.accounts, categories: refs.data.categories };
    return <EntryForm data={data} start={start} open={open} close={close} />;
  }
  const error = query.error ?? refs.error;
  return (
    <LoadingSheet open={open} close={close}>
      {error ? (
        <Text style={[type.body, { color: colors.danger }]}>{error}</Text>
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

function EntryForm({ data, start, open, close }: { data: Data; start?: TransferStart; open: boolean; close: () => void }) {
  const colors = useColors();
  const inputColors = useInputColors();
  const money = useMoney();
  const { existing, history, today } = data;
  const editing = existing !== null;

  // Archived accounts and categories only appear when the edited transaction already uses them.
  const accounts = withoutArchived(data.accounts, [existing?.accountId, existing?.toAccountId]);
  const activeAccountIds = accounts.filter((a) => !a.archivedAt).map((a) => a.id);
  const firstAccount = activeAccountIds[0] ?? null;
  // A started transfer names one side; the other is the first other active account.
  const otherThan = (aid: string | null) => activeAccountIds.find((a) => a !== aid) ?? null;
  const startFrom = start && !editing ? (start.from ?? otherThan(start.to ?? null)) : null;

  const [kind, setKind] = useState<TransactionType>(existing?.type ?? (start ? "transfer" : "expense"));
  const [text, setText] = useState(existing ? minorToInput(existing.amount) : start ? minorToInput(start.amount) : "");
  const [chosenCategoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [chosenAccountId, setAccountId] = useState<string | null>(existing?.accountId ?? startFrom ?? firstAccount);
  const [accountTouched, setAccountTouched] = useState(editing || startFrom !== null);
  const [toAccountId, setToAccountId] = useState<string | null>(
    existing?.toAccountId ?? (startFrom ? (start?.to ?? otherThan(startFrom)) : otherThan(existing?.accountId ?? firstAccount)),
  );
  const [date, setDate] = useState<LocalDay>(existing?.date ?? today);
  const [note, setNote] = useState(existing?.note ?? "");
  const [repeat, setRepeat] = useState<Rhythm | null>(null);
  // Whether it pays the repeating payment it looks like. Null: not touched, so the default holds.
  const [counts, setCounts] = useState<boolean | null>(null);
  const [keepAmount, setKeepAmount] = useState(false);
  const [takeUnrecorded, setTakeUnrecorded] = useState(true);
  // Money added to the account this is paid from. Tied to that account: another one starts empty.
  const [topUp, setTopUp] = useState<{ to: string | null; text: string; from: string | null }>({ to: null, text: "", from: null });
  const [showAll, setShowAll] = useState(false);
  const [picker, setPicker] = useState<"from" | "to" | "date" | "topUp" | "repeat" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Blocks a second save from a quick double tap, before `saving` has re-rendered.
  const busy = useRef(false);

  const amountInput = useRef<ComponentRef<typeof TextInput>>(null);
  const noteInput = useRef<ComponentRef<typeof TextInput>>(null);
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
    const ofKind = withoutArchived(data.categories, [existing?.categoryId]).filter((c) => c.kind === kind && c.id !== UNRECORDED_ID);
    const ranked = rankCategories(ofKind.map((c) => c.id), history, new Date(), today);
    const byId = new Map(ofKind.map((c) => [c.id, c]));
    return ranked.map((cid) => byId.get(cid)!);
  }, [kind, data.categories, history, today, existing?.categoryId, isTransfer]);

  const { payments, links } = data.tracked;
  const pays = existing?.repeatingDue ? payments.find((p) => p.id === existing.repeatingId && p.type === kind) : undefined;
  const match = pays ? { payment: pays, due: existing!.repeatingDue! } : repeat ? null : matchEntry(payments, links, { type: kind, note, date });
  // On for a new entry, and for one that already pays it.
  const paysMatch = match !== null && (counts ?? (!editing || pays !== undefined));
  // It is that payment, so its category and account are known, until others are chosen.
  const known = paysMatch && !isTransfer ? match.payment : null;
  const categoryId = chosenCategoryId ?? categories.find((c) => c.id === known?.categoryId)?.id ?? null;
  const accountId = accountTouched ? chosenAccountId : (activeAccountIds.find((a) => a === known?.accountId) ?? chosenAccountId);

  const suggestedId = !categoryId && note ? suggestCategoryForNote(note, kind, history) : null;
  const ordered = suggestedId
    ? [categories.find((c) => c.id === suggestedId)!, ...categories.filter((c) => c.id !== suggestedId)].filter(Boolean)
    : categories;
  let visible = showAll ? ordered : ordered.slice(0, TOP_CATEGORIES);
  if (categoryId && !visible.some((c) => c.id === categoryId)) {
    const selected = ordered.find((c) => c.id === categoryId);
    if (selected) visible = [selected, ...visible.slice(0, TOP_CATEGORIES - 1)];
  }

  const payer = data.accounts.find((a) => a.id === accountId);
  // A forgotten expense from before a balance check is already inside its unrecorded money.
  const leftovers = !editing && kind === "expense" ? unrecordedFor(data.unrecorded, accountId, date, payer?.balanceAsOf) : [];
  const leftover = leftovers.reduce((total, l) => total + l.amount, 0);
  const leftoverDays = [...new Set(leftovers.map((l) => format(fromLocalDay(l.date), "d MMM")))].join(", ");

  // Asked once the category is in, so it doesn't come and go while the amount is typed. Money taken
  // from Unrecorded has left the balance already, and so has anything dated before the balance was typed.
  const beforeBalance = !!payer?.balanceAsOf && date < payer.balanceAsOf;
  const asks = !editing && kind !== "income" && (isTransfer || categoryId !== null) && !(leftover > 0 && takeUnrecorded) && !beforeBalance;
  const short = asks && payer && amount ? shortBy(payer, amount) : 0;
  const topUpText = topUp.to === accountId ? topUp.text : "";
  const topUpAmount = short > 0 ? parseMoney(topUpText) : null;
  const topUpFrom =
    topUp.to === accountId && topUp.from ? topUp.from : accountId && topUpSource(data.transfers, history, accounts.filter((a) => !a.archivedAt), accountId);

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
    if (!accountTouched) setAccountId(suggestAccount(cid, history, activeAccountIds));
  };

  const newAmount = paysMatch && amount && amount !== match.payment.amount && amount !== existing?.amount ? amount : null;

  const openPicker = (which: "from" | "to" | "date" | "topUp" | "repeat") => {
    Keyboard.dismiss();
    setPicker(which);
  };

  const save = async () => {
    if (busy.current) return;
    // What is missing may be scrolled away while the note is typed: bring it into view.
    if (!amount) {
      amountInput.current?.focus();
      return setError(text ? amountError(text, "Enter an amount more than zero.") : "Enter an amount first.");
    }
    if (!isTransfer && !categoryId) {
      Keyboard.dismiss();
      return setError("Pick a category.");
    }

    const input = isTransfer
      ? { type: kind, amount, accountId, toAccountId, date, note }
      : { type: kind, amount, accountId, categoryId, date, note };

    if (repeat && !note.trim()) {
      noteInput.current?.focus();
      return setError("Add a note to name what repeats, like Rent.");
    }
    if (topUpAmount && !topUpFrom) return setError("Pick where the added money came from.");
    const what = isTransfer ? `moved to ${accountName(toAccountId)}` : (data.categories.find((c) => c.id === categoryId)?.name ?? "");
    // Dated before an account's balance was typed in: that balance already has it, so it stays put. Say so.
    const counted = data.accounts.filter((a) => (a.id === accountId || (isTransfer && a.id === toAccountId)) && a.balanceAsOf && date < a.balanceAsOf);
    const alreadyIn = counted.length > 0 ? `. Already counted in ${counted.map((a) => a.name).join(" and ")}'s balance` : "";

    const { transactionService, repeatingService } = container();
    const { note: _note, date: start, ...movement } = input;
    const repeating = repeat && { ...movement, name: note, ...repeat, start };
    const next = repeat ? `. Next on ${format(fromLocalDay(nextAfter({ ...repeat, start }, start)), "d MMM")}` : "";
    let alsoUndo: (() => Promise<void>) | undefined;
    // Turned off means null: not this payment. An edit that never had a link leaves it at that.
    const off = editing && !pays ? undefined : null;
    let link: Link | null | undefined = match ? (paysMatch ? { repeatingId: match.payment.id, repeatingDue: match.due } : off) : undefined;
    // The entry is saved by now, so a failure here mustn't invite saving it twice.
    const keepNewAmount = async () => {
      if (!match || !newAmount || !keepAmount) return;
      const { id, amount: usual } = match.payment;
      await repeatingService.setAmount(id, newAmount).catch(notifyError);
      alsoUndo = () => repeatingService.setAmount(id, usual);
    };

    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      if (repeating) {
        // Saved in a way of its own below: what repeats goes in first, and comes out if that fails.
        const separately = (leftover > 0 && takeUnrecorded) || !!topUpAmount;
        const { payment, transaction } = await repeatingService.createPaid(repeating, !separately);
        if (transaction) {
          Keyboard.dismiss();
          close();
          bumpLedger();
          showSnackbar(`${formatMoney(amount)} · ${what}${next}`, {
            label: "Undo",
            onPress: () => void repeatingService.delete(payment.id, [transaction.id]).then(bumpLedger).catch(notifyError),
          });
          return;
        }
        alsoUndo = () => repeatingService.delete(payment.id);
        link = { repeatingId: payment.id, repeatingDue: start };
      }
      if (leftover > 0 && takeUnrecorded) {
        const taken = await transactionService.takeFromUnrecorded(leftovers.map((l) => l.id), input, true, link);
        await keepNewAmount();
        Keyboard.dismiss();
        close();
        confirmTaken(taken, `${what}${next}`, alsoUndo);
        return;
      }
      if (topUpAmount) {
        const saved = await transactionService.createAll(
          [{ type: "transfer", amount: topUpAmount, accountId: topUpFrom, toAccountId: accountId, date }, input],
          [null, link],
        );
        await keepNewAmount();
        Keyboard.dismiss();
        close();
        confirmAddedAll(saved, `${money(amount)} · ${what}, and ${money(topUpAmount)} added to ${accountName(accountId)}${next}`, alsoUndo);
        return;
      }
      const saved = existing ? await transactionService.update(existing.id, input, link) : await transactionService.create(input, link);
      await keepNewAmount();
      Keyboard.dismiss();
      close();
      if (existing) {
        bumpLedger();
        showSnackbar(`Saved${alreadyIn}`);
      } else {
        confirmAddedAll([saved], `${formatMoney(amount)} · ${what}${alreadyIn}`, alsoUndo);
      }
    } catch (e) {
      await alsoUndo?.().catch(() => {});
      busy.current = false;
      setSaving(false);
      // An archived account or category: offer to unarchive it, then save again.
      if (e instanceof ArchivedError && (await askUnarchive(e))) return void save();
      setError(messageOf(e));
    }
  };

  const remove = async () => {
    if (!existing || busy.current) return;
    busy.current = true;
    try {
      await deleteWithUndo(existing.id);
      close();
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
            {/* Pinned, so they show while the note is being typed. */}
            {leftover > 0 && (
              <View style={styles.leftover}>
                <ListRow
                  title="Take it from Unrecorded"
                  subtitle={
                    !takeUnrecorded
                      ? `${money(leftover)} from ${leftoverDays} stays unrecorded; all of this comes off ${accountName(accountId)}`
                      : amount && amount > leftover
                        ? `${money(leftover)} from ${leftoverDays} is already counted there; only ${money(amount - leftover)} comes off ${accountName(accountId)}`
                        : `${money(leftover)} from ${leftoverDays} is waiting there, so this won't count twice or move the balance`
                  }
                  on={takeUnrecorded}
                  onPress={() => setTakeUnrecorded(!takeUnrecorded)}
                />
              </View>
            )}
            {match && (
              <View style={styles.leftover}>
                <ListRow
                  title={`Counts as ${match.payment.name}`}
                  subtitle={`Due ${format(fromLocalDay(match.due), "d MMM")}`}
                  on={paysMatch}
                  onPress={() => setCounts(!paysMatch)}
                />
                {newAmount && (
                  <ListRow
                    title={`Use ${money(newAmount)} from now on`}
                    subtitle={`${match.payment.name} is usually ${money(match.payment.amount)}`}
                    on={keepAmount}
                    onPress={() => setKeepAmount(!keepAmount)}
                  />
                )}
              </View>
            )}
            {error && (
              <Text accessibilityLiveRegion="polite" style={[type.label, { color: colors.danger }]}>
                {error}
              </Text>
            )}
            <Button label={editing ? "Save changes" : topUpAmount ? "Save both" : SAVE_LABEL[kind]} onPress={() => void save()} busy={saving} />
          </View>
        }
      >
        <Segmented options={TRANSACTION_TYPE_OPTIONS} value={kind} onChange={changeKind} />

        <AmountInput
          ref={amountInput}
          value={text}
          onChange={(t) => {
            setText(t);
            setError(null);
          }}
        />

        {!isTransfer && (
          <Field label={suggestedId ? "Category · first one matches your note" : "Category"}>
            {/* "N more" fades the extra chips in and out; the sheet glides to its new height. */}
            <View style={styles.wrap}>
              <LayoutAnimationConfig skipEntering>
                {visible.map((c) => (
                  <Reflow key={c.id} fadeOut={false}>
                    <Chip
                      label={c.name}
                      color={paletteColor(colors, c.colorIndex)}
                      selected={c.id === categoryId}
                      onPress={() => pickCategory(c.id)}
                    />
                  </Reflow>
                ))}
                {ordered.length > TOP_CATEGORIES && (
                  <Reflow key="more" fadeOut={false}>
                    <Chip label={showAll ? "Fewer" : `${ordered.length - TOP_CATEGORIES} more`} onPress={() => setShowAll(!showAll)} />
                  </Reflow>
                )}
              </LayoutAnimationConfig>
            </View>
          </Field>
        )}

        {short > 0 && payer && (
          <TopUpQuestion
            account={payer}
            short={short}
            text={topUpText}
            onChangeText={(text) => {
              setTopUp({ to: accountId, text, from: topUp.to === accountId ? topUp.from : null });
              setError(null);
            }}
            amounts={topUpAmounts(data.transfers, payer.id, short)}
            source={data.accounts.find((a) => a.id === topUpFrom)}
            onPickSource={() => openPicker("topUp")}
            onPickOther={() => openPicker("from")}
          />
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
              <DetailDivider />
              <DetailRow
                icon="transfer"
                label="To"
                value={accounts.length < 2 ? "Add a second account in Settings" : accountName(toAccountId)}
                onPress={() => openPicker("to")}
              />
            </>
          )}
          <DetailDivider />
          <DetailRow icon="calendar" label="Date" value={dayLabel(date, today)} onPress={() => openPicker("date")} />
          {!editing && (
            <>
              <DetailDivider />
              <DetailRow icon="repeat" label="Repeat" value={repeat ? repeatLabel(repeat) : "Never"} active={repeat !== null} onPress={() => openPicker("repeat")} />
            </>
          )}
          <DetailDivider />
          <View style={styles.noteRow}>
            <Icon name="note" color={colors.inkMuted} size={20} />
            <TextInput
              ref={noteInput}
              accessibilityLabel="Note"
              placeholder={repeat ? "Name it, e.g. Rent" : "Add a note"}
              {...inputColors}
              value={note}
              onChangeText={setNote}
              maxLength={200}
              returnKeyType="done"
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
      <PickerSheet
        open={picker === "topUp"}
        title="Where did the money come from?"
        items={accountItems(accountId)}
        selectedId={topUpFrom}
        onPick={(from) => setTopUp({ to: accountId, text: topUpText, from })}
        onClose={() => setPicker(null)}
      />
      <RepeatSheet open={picker === "repeat"} value={repeat} start={date} allowNever onPick={setRepeat} onClose={() => setPicker(null)} />
      <Sheet open={picker === "date"} onClose={() => setPicker(null)} title="Date">
        <View style={styles.quickDays}>
          {[today, addDays(today, -1)].map((d) => (
            <Chip
              key={d}
              label={dayLabel(d, today)}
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

const styles = StyleSheet.create({
  loading: { gap: spacing.lg },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  details: { borderRadius: radius.xl, overflow: "hidden" },
  noteRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg },
  noteInput: { flex: 1, minHeight: 52, paddingVertical: 0, paddingHorizontal: 0 },
  leftover: { marginHorizontal: -spacing.lg },
  footer: { gap: spacing.sm },
  quickDays: { flexDirection: "row", gap: spacing.sm },
});
