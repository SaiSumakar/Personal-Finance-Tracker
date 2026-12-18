import type { TextStyle } from "react-native";

// Four roles only; rank comes from weight. Sizes scale with the system font size (allowFontScaling).
export const type = {
  balance: { fontSize: 34, lineHeight: 40, fontWeight: "700" },
  title: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  body: { fontSize: 15, lineHeight: 20, fontWeight: "400" },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
} satisfies Record<string, TextStyle>;

export type TypeRole = keyof typeof type;

/** Every amount uses tabular figures so columns of numbers line up. */
export const tabular: TextStyle = { fontVariant: ["tabular-nums"] };

/** The one emphasis weight: selected chips and tabs, day headings, figures that lead. */
export const strong: TextStyle = { fontWeight: "600" };
