import { StyleSheet, Text, TextInput, View } from "react-native";

import { useMoney } from "@/components/Amount";
import { Chip, useInputColors } from "@/components/controls";
import { Icon } from "@/components/Icon";
import type { Account } from "@/domain/entities/account";
import { minorToInput, parseMoney } from "@/domain/money";
import { cleanAmountInput } from "@/domain/quick-entry";
import { paletteColor, radius, spacing, strong, tabular, touchTarget, type, useColors } from "@/theme";

type Props = {
  account: Account & { balance: number };
  /** What paying takes the account below zero by. */
  short: number;
  /** The top-up as typed; empty means none. */
  text: string;
  onChangeText: (text: string) => void;
  /** One-tap amounts. */
  amounts: number[];
  source: Account | undefined;
  onPickSource: () => void;
  /** The payment came from somewhere else. */
  onPickOther: () => void;
};

/**
 * Asked when a payment takes an account below zero: the money must have come from somewhere, so ask
 * for the real top-up and save it with the payment. Optional: leaving it empty saves the payment alone.
 */
export function TopUpQuestion({ account, short, text, onChangeText, amounts, source, onPickSource, onPickOther }: Props) {
  const colors = useColors();
  const inputColors = useInputColors();
  const money = useMoney();
  const added = parseMoney(text) ?? 0;
  const left = added - short;

  return (
    <View style={[styles.box, { backgroundColor: colors.track }]}>
      <View style={styles.head}>
        <Icon name="warning" color={colors.warning} size={18} />
        <View style={styles.text}>
          <Text style={[type.body, strong, { color: colors.ink }]}>
            {account.name} has {money(account.balance)}, so this is {money(short)} short
          </Text>
          {/* The result takes the question's place: below the field, the keyboard would cover it. */}
          <Text accessibilityLiveRegion="polite" style={[type.label, { color: added > 0 && left < 0 ? colors.warning : colors.inkMuted }]}>
            {added === 0
              ? `Paid from another account? Change it here. Or, if you added money to ${account.name}, enter the full amount.`
              : left < 0
                ? `With ${money(added)} added, it's still ${money(-left)} short.`
                : `With ${money(added)} added, it will have ${money(left)} left.`}
          </Text>
        </View>
      </View>

      {/* The account choice comes first: this question pushes the "Paid from" row down the sheet. */}
      <View style={styles.wrap}>
        <Chip
          label={`Paid from ${account.name}`}
          color={paletteColor(colors, account.colorIndex)}
          hint="Changes the account"
          icon="expand"
          onPress={onPickOther}
        />
      </View>

      <View style={[styles.amountRow, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        <Text style={[type.title, { color: text ? colors.ink : colors.inkMuted }]}>₹</Text>
        <TextInput
          accessibilityLabel={`Amount added to ${account.name}`}
          value={text}
          onChangeText={(t) => onChangeText(cleanAmountInput(t))}
          placeholder="Amount added"
          {...inputColors}
          keyboardType="decimal-pad"
          inputMode="decimal"
          style={[type.title, tabular, styles.amount, { color: colors.ink }]}
        />
      </View>
      <View style={styles.wrap}>
        {amounts.map((amount) => (
          <Chip
            key={amount}
            label={money(amount)}
            selected={amount === added}
            // A second tap takes it back.
            onPress={() => onChangeText(amount === added ? "" : minorToInput(amount))}
          />
        ))}
      </View>

      {added > 0 && (
        <View style={styles.wrap}>
          <Chip
            label={source ? `Added from ${source.name}` : "Pick where it came from"}
            color={source && paletteColor(colors, source.colorIndex)}
            hint="Changes where the money came from"
            icon="expand"
            onPress={onPickSource}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
  head: { flexDirection: "row", gap: spacing.sm },
  text: { flex: 1, gap: 2 },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
  },
  amount: { flex: 1, minHeight: touchTarget, paddingVertical: 0, paddingHorizontal: 0 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
