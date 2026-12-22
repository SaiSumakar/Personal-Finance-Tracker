import { Pressable, StyleSheet, Text } from "react-native";

import { Amount, useMoney } from "@/components/Amount";
import { Icon } from "@/components/Icon";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

/** Small to look at, full size to touch. */
const HEIGHT = 32;
const HIT_SLOP = (touchTarget - HEIGHT) / 2;
/** Space between wrapped rows of pills, so their touch areas don't overlap. */
export const PILL_ROW_GAP = HIT_SLOP * 2;

type Props = {
  name: string;
  amount: number;
  /** After the amount, e.g. "was due". */
  detail?: string;
  /** What a screen reader adds after the amount, e.g. "for today". */
  hint: string;
  /** Shows a tick and reads as unavailable. */
  done?: boolean;
  onPress: () => void;
};

/** A quiet dashed pill that adds a ready-made expense with one tap. */
export function QuickPill({ name, amount, detail, hint, done = false, onPress }: Props) {
  const colors = useColors();
  const money = useMoney();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Add ${name}, ${money(amount)}, ${detail ? `${detail}, ` : ""}${hint}`}
      accessibilityState={{ disabled: done }}
      onPress={onPress}
      hitSlop={{ top: HIT_SLOP, bottom: HIT_SLOP }}
      style={({ pressed }) => [styles.pill, { borderColor: colors.line, backgroundColor: pressed ? colors.track : "transparent" }]}
    >
      <Icon name={done ? "check" : "add"} color={done ? colors.income : colors.inkMuted} size={14} />
      <Text numberOfLines={1} style={[type.label, styles.name, { color: colors.inkMuted }]}>
        {name}
      </Text>
      <Amount value={amount} role="label" color={colors.inkMuted} />
      {detail && <Text style={[type.label, { color: colors.inkMuted }]}>· {detail}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: HEIGHT,
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  name: { flexShrink: 1 },
});
