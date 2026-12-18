import { useColorScheme } from "react-native";

import { dark, light, type Palette } from "./colors";

export { type } from "./typography";
export { tabular, type TypeRole } from "./typography";
export { controlHeight, fabSize, motion, radius, spacing, tabBar, touchTarget } from "./spacing";
export type { Palette } from "./colors";

// The theme setting reaches here through Appearance.setColorScheme (settings store).
export function useColors(): Palette {
  return useColorScheme() === "dark" ? dark : light;
}

/** A category's or account's color from its palette index. */
export const paletteColor = (colors: Palette, index: number) => colors.categories[index % colors.categories.length];
