import { useColorScheme } from "react-native";

import { dark, light, type Palette } from "./colors";

export { type } from "./typography";
export { tabular, type TypeRole } from "./typography";
export { fabSize, radius, spacing, tabBar, touchTarget } from "./spacing";
export type { Palette } from "./colors";

// shortcut: follows the system scheme only; the Appearance setting (light/dark/system) arrives with settings.
export function useColors(): Palette {
  return useColorScheme() === "dark" ? dark : light;
}
