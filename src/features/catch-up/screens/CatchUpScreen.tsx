import { format } from "date-fns";
import { router, Stack } from "expo-router";
import { useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import type { FellDue } from "@/application/repeating.service";
import { Amount, useMoney } from "@/components/Amount";
import { Button, Chip, Dot, Group, IconButton, ListRow } from "@/components/controls";
import { EmptyState } from "@/components/EmptyState";
import { PickerSheet } from "@/components/PickerSheet";
import { PILL_ROW_GAP, QuickPill } from "@/components/QuickPill";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import { UNRECORDED_ID, type MissedDays } from "@/domain/catch-up";
import { addDays, dayLabel, daysBetween, fromLocalDay, today as todayOf, type LocalDay } from "@/domain/dates";
import type { Account } from "@/domain/entities/account";
import type { Category } from "@/domain/entities/category";
import type { CatchUpItem, Settings } from "@/domain/entities/settings";
import { mainAccount, quickCards, rankCategories, type HistoryItem } from "@/domain/quick-entry";
import { bumpLedger, messageOf, notifyError, useLedgerQuery } from "@/features/ledger/ledger.store";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { FormSkeleton } from "@/features/shared/form";
import { paletteColor, radius, spacing, strong, type, useColors } from "@/theme";

import { BalanceCheck } from "../components/BalanceCheck";
import { CaughtUp, type CaughtUpSummary } from "../components/CaughtUp";
import { Composer } from "../components/Composer";
import { DateChip } from "../components/DateChip";
import { FooterScreen } from "../components/FooterScreen";
import { findMissed } from "../missed";

type Suggestion = CatchUpItem & { key: string; name: string };

type Data = {
  missed: MissedDays;
  today: LocalDay;
  history: HistoryItem[];
  accounts: Account[];
  categories: Category[];
  /** Repeating payments that fell due on a missed day. */
  due: Suggestion[];
  /** Everyday purchases, for any day. */
  usual: Omit<Suggestion, "date">[];
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Catch up in a minute: add what you remember for the missed days, save it all together, then
 * optionally check balances so whatever was forgotten is at least counted.
 */
export function CatchUpScreen() {
  const { data, error } = useLedgerQuery(async () => {
    const { accountService, categoryService, transactionService, repeatingService } = container();
    const { settings } = useSettingsStore.getState();
    const today = todayOf();
    const [history, firstUsed, accounts, categories] = await Promise.all([
      transactionService.history(today),
      transactionService.firstUsedDay(),
      accountService.list(),
      categoryService.list({ kind: "expense" }),
    ]);
    const missed = findMissed(history, firstUsed, today, settings.caughtUpTo);
    const fellDue = missed ? await repeatingService.fellDue(missed.first, missed.last, today, settings.ignoredRepeats) : [];
    return { missed, today, history, accounts, categories, fellDue };
  }, "catch-up");
  // What to catch up on is settled on opening: saving must not change the days under the list.
  const [frozen, setFrozen] = useState<Data | null>(null);

  if (data?.missed && !frozen) setFrozen(prepare({ ...data, missed: data.missed }));
  if (frozen) return <CatchUp data={frozen} />;
  if (!data && !error) return <FormSkeleton />;
  return (
    <FooterScreen footer={<Button label="Done" onPress={router.back} />}>
      <EmptyState title={error ? "Couldn't load your entries" : "You're up to date"} body={error ?? "No missed days to fill in."} />
    </FooterScreen>
  );
}

function prepare({ fellDue, ...data }: Omit<Data, "due" | "usual"> & { fellDue: FellDue[] }): Data {
  const { missed, history } = data;
  const accounts = new Set(data.accounts.map((a) => a.id));
  const categories = data.categories.filter((c) => c.id !== UNRECORDED_ID);
  const known = new Map(categories.map((c) => [c.id, c.name]));
  const due = fellDue.flatMap((d) =>
    d.categoryId && known.has(d.categoryId) && d.accountId && accounts.has(d.accountId)
      ? [{ key: `${d.name}:${d.due}`, name: capital(d.name), date: d.due, amount: d.amount, categoryId: d.categoryId, accountId: d.accountId, note: d.name, repeatingId: d.repeatingId }]
      : [],
  );
  const usable = history.filter((t) => accounts.has(t.accountId) && t.categoryId && known.has(t.categoryId));
  const usual = missed.long
    ? []
    : // As things were when the gap began: the habits that were probably missed.
      quickCards(usable, new Date(), missed.first).map((c) => ({ ...c, name: capital(c.note ?? known.get(c.categoryId)!) }));
  return { ...data, categories, due, usual };
}

type Step = "days" | "balance" | "done";

function CatchUp({ data }: { data: Data }) {
  const { missed, today, history, accounts, categories } = data;
  const colors = useColors();
  const money = useMoney();
  const update = useSettingsStore((s) => s.update);
  const startDay = useSettingsStore((s) => s.settings.cycleStartDay);
  const [step, setStep] = useState<Step>("days");
  const [draft, setDraft] = useState<Settings["catchUpDraft"]>(() => usableDraft(useSettingsStore.getState().settings.catchUpDraft, data));
  const [day, setDay] = useState(missed.long ? missed.last : missed.first);
  // What the chip shows is what new entries get, whatever their category. A choice holds for its day only.
  const [startAccountId] = useState(() => mainAccount(history, accounts.map((a) => a.id))!);
  const [accountId, setAccountId] = useState(startAccountId);
  /** Choosing an account: for new entries, or for the added one at this index. */
  const [picking, setPicking] = useState<"new" | number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<CaughtUpSummary>({ count: 0, total: 0, unrecorded: 0 });
  const pending = useRef(false);
  const busy = useRef(false);
  // Writes go out in order, so the stored list is always the latest one.
  const writing = useRef<Promise<void>>(Promise.resolve());

  const { items, quiet } = draft;
  const days = Array.from({ length: daysBetween(missed.first, missed.last) + 1 }, (_, i) => addDays(missed.first, i));
  const total = items.reduce((t, i) => t + i.amount, 0);
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  // Ranked once: chips that move between entries would be tapped by mistake.
  const [ranked] = useState(() => rankCategories(categories.map((c) => c.id), history, new Date(), today).map((id) => categoryById.get(id)!));

  const change = (next: Settings["catchUpDraft"]) => {
    setDraft(next);
    setError(null);
    writing.current = writing.current.then(() => update({ catchUpDraft: next })).catch(notifyError);
  };
  const showDay = (next: LocalDay) => {
    if (next === day) return;
    setDay(next);
    setAccountId(startAccountId);
  };
  const add = (item: CatchUpItem) => change({ items: [...items, item], quiet: quiet.filter((d) => d !== item.date) });

  const save = async () => {
    if (busy.current) return;
    if (pending.current) return setError("Pick a category for the amount you typed, or clear it.");
    busy.current = true;
    Keyboard.dismiss();
    setSaving(true);
    const before = useSettingsStore.getState().settings.caughtUpTo;
    try {
      const { transactionService } = container();
      const saved =
        items.length > 0
          ? await transactionService.createAll(
              items.map(({ repeatingId: _, ...i }) => ({ type: "expense", ...i })),
              items.map(({ repeatingId, date }) => (repeatingId ? { repeatingId, repeatingDue: date } : undefined)),
            )
          : [];
      // Saved from here on: failing to note that must not invite saving the list twice.
      await writing.current;
      await update({ caughtUpTo: missed.last, catchUpDraft: { items: [], quiet: [] } }).catch(notifyError);
      bumpLedger();
      setSummary({ count: saved.length, total, unrecorded: 0 });
      setStep("balance");
      if (saved.length > 0) {
        showSnackbar(`Saved ${saved.length} · ${money(total)}`, {
          label: "Undo",
          onPress: () =>
            void transactionService
              .deleteAll(saved.map((t) => t.id))
              .then(() => update({ caughtUpTo: before, catchUpDraft: draft }))
              .then(() => {
                bumpLedger();
                setStep("days");
              })
              .catch(notifyError),
        });
      }
    } catch (e) {
      setError(messageOf(e));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  if (step === "balance") {
    return (
      <BalanceCheck
        missed={missed}
        startDay={startDay}
        onDone={(unrecorded) => {
          setSummary((s) => ({ ...s, unrecorded }));
          setStep("done");
        }}
        onUndone={() => setStep("balance")}
      />
    );
  }
  if (step === "done") return <CaughtUp summary={summary} />;

  const shown = items.map((item, index) => ({ item, index })).filter(({ item }) => missed.long || item.date === day);
  const isAdded = (s: CatchUpItem) => items.some((i) => i.date === s.date && i.note === s.note && i.amount === s.amount && i.categoryId === s.categoryId);
  const due = data.due.filter((d) => (missed.long || d.date === day) && !isAdded(d));
  const where = dayLabel(day, today).replace("Yesterday", "yesterday");

  return (
    <FooterScreen
      footer={
        <>
          {error && (
            <Text accessibilityLiveRegion="polite" style={[type.label, { color: colors.danger }]}>
              {error}
            </Text>
          )}
          <Button label={items.length > 0 ? `Save ${items.length} · ${money(total)}` : "Nothing to add"} onPress={() => void save()} busy={saving} variant={items.length > 0 ? "filled" : "tonal"} />
        </>
      }
    >
      <Stack.Screen options={{ title: `Catch up on ${missed.count} days` }} />
      {missed.long ? (
        <Text style={[type.body, styles.intro, { color: colors.inkMuted }]}>
          Add bills and big purchases you remember. Leave the small things: the balance check covers them.
        </Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.strip}
          contentContainerStyle={styles.days}
          keyboardShouldPersistTaps="handled"
        >
          {days.map((d) => (
            <DayTab
              key={d}
              day={d}
              count={items.filter((i) => i.date === d).length}
              quiet={quiet.includes(d)}
              selected={d === day}
              onPress={() => showDay(d)}
            />
          ))}
        </ScrollView>
      )}

      <Composer
        categories={ranked}
        onPending={(is) => {
          pending.current = is;
          setError(null);
        }}
        hint={`Pick a category to add it to ${where}.`}
        onAdd={(entry) => add({ ...entry, date: day, accountId })}
      >
        {missed.long && <DateChip date={day} max={missed.last} today={today} onChange={showDay} />}
        <Chip
          label={`From ${accountById.get(accountId)?.name}`}
          color={paletteColor(colors, accountById.get(accountId)?.colorIndex ?? 0)}
          hint="Changes the account"
          icon="expand"
          onPress={() => {
            Keyboard.dismiss();
            setPicking("new");
          }}
        />
      </Composer>

      {(due.length > 0 || data.usual.length > 0) && (
        <View style={styles.pills}>
          {due.map(({ key, name, ...item }) => (
            <QuickPill
              key={key}
              name={name}
              amount={item.amount}
              detail={missed.long ? `due ${format(fromLocalDay(item.date), "d MMM")}` : "was due"}
              hint={`to ${dayLabel(item.date, today)}`}
              onPress={() => add(item)}
            />
          ))}
          {data.usual.map(({ key, name, amount, categoryId, accountId: from, note }) => (
            <QuickPill
              key={key}
              name={name}
              amount={amount}
              hint={`to ${where}`}
              onPress={() => add({ date: day, amount, categoryId, accountId: from, note })}
            />
          ))}
        </View>
      )}

      {shown.length > 0 ? (
        <Group title={missed.long ? "Added" : `Added to ${where}`}>
          {shown.map(({ item, index }) => {
            const category = categoryById.get(item.categoryId);
            const name = category?.name ?? "Uncategorised";
            return (
              <ListRow
                key={index}
                chevron={false}
                onPress={() => {
                  Keyboard.dismiss();
                  setPicking(index);
                }}
                title={item.note ? capital(item.note) : name}
                subtitle={[missed.long && dayLabel(item.date, today), item.note && name, accountById.get(item.accountId)?.name]
                  .filter(Boolean)
                  .join(" · ")}
                left={<Dot color={category ? paletteColor(colors, category.colorIndex) : colors.line} />}
                right={
                  <View style={styles.right}>
                    <Amount value={item.amount} kind="expense" />
                    <IconButton
                      icon="close"
                      label={`Remove ${item.note ?? name}, ${money(item.amount)}`}
                      onPress={() => change({ items: items.filter((_, i) => i !== index), quiet })}
                    />
                  </View>
                }
              />
            );
          })}
        </Group>
      ) : (
        !missed.long && (
          <View style={styles.quiet}>
            <Chip
              label={quiet.includes(day) ? `Nothing spent on ${where}` : "I spent nothing this day"}
              selected={quiet.includes(day)}
              onPress={() => {
                const marked = quiet.includes(day);
                change({ items, quiet: marked ? quiet.filter((d) => d !== day) : [...quiet, day] });
                // On to the next day that has nothing yet.
                const next = days.find((d) => d > day && !quiet.includes(d) && !items.some((i) => i.date === d));
                if (!marked && next) showDay(next);
              }}
            />
          </View>
        )
      )}

      <PickerSheet
        open={picking !== null}
        title="Paid from"
        items={accounts.map((a) => ({ id: a.id, label: a.name, color: paletteColor(colors, a.colorIndex) }))}
        selectedId={typeof picking === "number" ? (items[picking]?.accountId ?? null) : accountId}
        onPick={(id) => {
          if (typeof picking === "number") change({ items: items.map((item, i) => (i === picking ? { ...item, accountId: id } : item)), quiet });
          else setAccountId(id);
        }}
        onClose={() => setPicking(null)}
      />
    </FooterScreen>
  );
}

/** A list kept from before, without days, accounts or categories that no longer apply, or payments that were paid meanwhile. */
function usableDraft(draft: Settings["catchUpDraft"], { missed, accounts, categories, due }: Data): Settings["catchUpDraft"] {
  // A long gap has no day tabs, and its calendar allows earlier days.
  const inGap = (day: LocalDay) => day <= missed.last && (missed.long || day >= missed.first);
  return {
    items: draft.items.filter(
      (i) =>
        inGap(i.date) &&
        (!i.repeatingId || due.some((d) => d.repeatingId === i.repeatingId && d.date === i.date)) &&
        accounts.some((a) => a.id === i.accountId) && categories.some((c) => c.id === i.categoryId),
    ),
    quiet: draft.quiet.filter(inGap),
  };
}

type DayTabProps = { day: LocalDay; count: number; quiet: boolean; selected: boolean; onPress: () => void };

function DayTab({ day, count, quiet, selected, onPress }: DayTabProps) {
  const colors = useColors();
  const date = fromLocalDay(day);
  const status = count > 0 ? `${count} added` : quiet ? "Nothing" : "–";
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={`${format(date, "EEEE d MMMM")}, ${count > 0 || quiet ? status : "empty"}`}
      onPress={onPress}
      style={[
        styles.day,
        selected ? { backgroundColor: colors.accentSoft, borderColor: colors.accent } : { backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      <Text style={[type.body, strong, { color: selected ? colors.accent : colors.ink }]}>{format(date, "EEE d")}</Text>
      <Text style={[type.label, { color: selected ? colors.accent : colors.inkMuted }]}>{status}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  intro: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  strip: { flexGrow: 0 },
  days: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  day: {
    minWidth: 78,
    minHeight: 56,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.sm,
    rowGap: PILL_ROW_GAP,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.xl,
  },
  // The 48dp remove button reaches into the row's padding, so rows keep their usual height.
  right: { flexDirection: "row", alignItems: "center", marginRight: -spacing.md, marginVertical: -spacing.md },
  quiet: { flexDirection: "row", marginHorizontal: spacing.lg },
});
