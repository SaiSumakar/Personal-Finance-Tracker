import { Text, type StyleProp, type TextStyle } from "react-native";

import { formatMoney } from "@/domain/money";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { tabular, type, useColors, type TypeRole } from "@/theme";

type Props = {
  /** Integer minor units (paise). */
  value: number;
  /** income shows "+" in green; expense shows "−" in ink (spending is normal, not an error). */
  kind?: "income" | "expense" | "plain";
  role?: TypeRole;
  color?: string;
  style?: StyleProp<TextStyle>;
};

export function Amount({ value, kind = "plain", role = "body", color, style }: Props) {
  const colors = useColors();
  const hidden = useSettingsStore((s) => s.settings.hideBalances);
  const currency = useSettingsStore((s) => s.settings.currency);

  const signed = kind === "expense" ? -Math.abs(value) : value;
  const text = formatMoney(signed, currency);
  const shown = hidden ? "₹ • • • •" : kind === "income" ? `+${text}` : text;
  const tint = color ?? (kind === "income" ? colors.income : colors.ink);

  return (
    <Text
      style={[type[role], tabular, { color: tint }, style]}
      accessibilityLabel={hidden ? "Amount hidden" : `${signed < 0 ? "minus " : ""}${formatMoney(Math.abs(signed), currency)}`}
    >
      {shown}
    </Text>
  );
}
