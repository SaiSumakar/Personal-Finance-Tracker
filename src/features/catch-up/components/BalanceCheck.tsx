import { router, Stack } from "expo-router";
import { useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, View } from "react-native";

import { Amount, useMoney } from "@/components/Amount";
import { Button, Card, Dot, TextField } from "@/components/controls";
import { showSnackbar } from "@/components/Snackbar";
import { container } from "@/di/container";
import type { MissedDays } from "@/domain/catch-up";
import { parseMoney } from "@/domain/money";
import { cleanAmountInput } from "@/domain/quick-entry";
import { belowZeroHint, isBelowZero, isOwing } from "@/domain/top-up";
import { bumpLedger, messageOf, notifyError } from "@/features/ledger/ledger.store";
import { useRefs } from "@/features/ledger/use-refs";
import { paletteColor, spacing, type, useColors } from "@/theme";

import { FooterScreen } from "./FooterScreen";

type Props = {
  missed: MissedDays;
  startDay: number;
  /** Goes on, with what was saved as unrecorded. */
  onDone: (unrecorded: number) => void;
  /** The unrecorded money was taken back with Undo. */
  onUndone: () => void;
};

/** Optional: compare real balances with Trace's. What is missing can be saved as unrecorded money. */
export function BalanceCheck({ missed, startDay, onDone, onUndone }: Props) {
  const colors = useColors();
  const money = useMoney();
  // Live, so a transfer added from here shows up at once.
  const accounts = useRefs().data?.accounts.filter((a) => !a.archivedAt) ?? [];
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const rows = accounts.map((account) => {
    // A card's or loan's balance is what is owed: typed as a plain amount, kept as a negative one.
    const owed = isOwing(account);
    const entered = parseMoney(typed[account.id] ?? "");
    const real = entered === null ? null : owed ? -entered : entered;
    return { account, owed, missing: real === null ? null : account.balance - real };
  });
  const leftovers = rows.flatMap(({ account, missing }) => (missing !== null && missing > 0 ? [{ accountId: account.id, amount: missing }] : []));
  const total = leftovers.reduce((t, l) => t + l.amount, 0);
  const checked = rows.some((r) => r.missing !== null);
  const more = rows.some((r) => r.missing !== null && r.missing < 0);
  const off = rows.some((r) => r.missing || isBelowZero(r.account));

  const result = (missing: number | null) =>
    missing === null ? "" : missing === 0 ? " · matches" : missing > 0 ? ` · ${money(missing)} not recorded` : ` · ${money(-missing)} more than Trace has`;

  const record = async () => {
    if (busy.current) return;
    busy.current = true;
    Keyboard.dismiss();
    setSaving(true);
    try {
      const { transactionService } = container();
      const saved = await transactionService.recordUnrecorded(leftovers, missed.first, missed.last, startDay);
      bumpLedger();
      onDone(total);
      showSnackbar(`${money(total)} saved as unrecorded`, {
        label: "Undo",
        onPress: () =>
          void transactionService
            .deleteAll(saved.map((t) => t.id))
            .then(() => {
              bumpLedger();
              onUndone();
            })
            .catch(notifyError),
      });
    } catch (e) {
      busy.current = false;
      setSaving(false);
      setError(messageOf(e));
    }
  };

  return (
    <FooterScreen
      footer={
        <>
          {error && (
            <Text accessibilityLiveRegion="polite" style={[type.label, { color: colors.danger }]}>
              {error}
            </Text>
          )}
          {total > 0 ? (
            <>
              <Button label={`Save ${money(total)} as unrecorded`} onPress={() => void record()} busy={saving} />
              <Button label="Finish without it" variant="outline" disabled={saving} onPress={() => onDone(0)} />
            </>
          ) : (
            <Button label={checked ? "Finish" : "Skip"} variant={checked ? "filled" : "tonal"} onPress={() => onDone(0)} />
          )}
        </>
      }
    >
      <Stack.Screen options={{ title: "Does this match?" }} />
      <Text style={[type.body, styles.intro, { color: colors.inkMuted }]}>
        Optional. Look up a real balance, in your bank app or your wallet, to find anything you forgot.
      </Text>
      {rows.map(({ account, owed, missing }) => (
        <Card key={account.id}>
          <View style={styles.head}>
            <Dot color={paletteColor(colors, account.colorIndex)} size={10} />
            <Text numberOfLines={1} style={[type.title, styles.name, { color: colors.ink }]}>
              {account.name}
            </Text>
            <Text style={[type.label, { color: colors.inkMuted }]}>
              Trace has <Amount value={account.balance} role="label" />
            </Text>
          </View>
          <TextField
            // The result sits above the field: below it, the keyboard would cover it.
            label={`${owed ? "What you really owe now" : "Real balance now"}${result(missing)}`}
            accessibilityLabel={`${account.name}, ${owed ? "what you really owe now" : "real balance now"}`}
            value={typed[account.id] ?? ""}
            onChangeText={(t) => {
              setTyped({ ...typed, [account.id]: cleanAmountInput(t) });
              setError(null);
            }}
            placeholder="₹0"
            keyboardType="decimal-pad"
            inputMode="decimal"
          />
          {isBelowZero(account) && <Text style={[type.label, { color: colors.inkMuted }]}>{belowZeroHint(account.type)}</Text>}
        </Card>
      ))}
      {off && (
        <View style={styles.other}>
          <Text style={[type.label, { color: colors.inkMuted }]}>
            Moved money between accounts, paid a card bill or got paid? Add that first, so it isn&apos;t counted as spending.
            {more && " More money than Trace has means income or a transfer is missing, or something was added twice."}
          </Text>
          <Button label="Add a transfer or income" variant="tonal" onPress={() => router.push("/add")} />
        </View>
      )}
    </FooterScreen>
  );
}

const styles = StyleSheet.create({
  intro: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { flex: 1 },
  other: { marginHorizontal: spacing.lg, gap: spacing.md, alignItems: "flex-start" },
});
