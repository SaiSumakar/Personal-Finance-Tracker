import { useColorScheme } from "react-native";

import { dark, light, type Palette } from "./colors";

export { type } from "./typography";
export { tabular, type TypeRole } from "./typography";
export { fabSize, radius, spacing, tabBar, touchTarget } from "./spacing";
export type { Palette } from "./colors";

// The theme setting reaches here through Appearance.setColorScheme (settings store).
export function useColors(): Palette {
  return useColorScheme() === "dark" ? dark : light;
}
