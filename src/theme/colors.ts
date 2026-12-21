// "Banknote colors" world (docs/REBUILD_PLAN.md §6). Contrast verified by scripts/check-theme.mjs.

export type Palette = {
  ground: string; // screen background (paper)
  surface: string; // cards, lists, charts
  ink: string; // primary text and amounts
  inkMuted: string; // secondary text
  line: string; // hairlines and borders
  header: string; // the guilloche balance header
  headerRaised: string; // the divider and pressed row inside the header
  onHeader: string; // text on the header
  headerAccent: string; // actions on the header and snackbars (e.g. "Undo")
  accent: string; // primary action only (Add button, selection)
  onAccent: string;
  accentSoft: string; // selected-tab highlight; accent icons sit on it
  track: string; // the bed under pill tabs, skeleton blocks, tonal fills
  scrim: string; // behind sheets
  income: string;
  danger: string; // over budget, destructive (always paired with a hatch or icon)
  warning: string; // spending ahead of pace (always paired with words)
  categories: readonly string[]; // rupee-note colors, one per category
};

export const light: Palette = {
  ground: "#F4F1EA",
  surface: "#FFFFFF",
  ink: "#1E2A33",
  inkMuted: "#56636D",
  line: "#1E2A331F",
  header: "#1E2A33",
  headerRaised: "#2A3945",
  onHeader: "#F4F1EA",
  headerAccent: "#C9B6EC",
  accent: "#6B4E9B",
  onAccent: "#FFFFFF",
  accentSoft: "#ECE6F5",
  track: "#1E2A330F",
  scrim: "#1E2A3366",
  income: "#1F7A4D",
  danger: "#B3261E",
  warning: "#8A5300",
  categories: [
    "#6B4E9B", // lavender, ₹100
    "#2E7DAF", // blue, ₹50
    "#A07E12", // gold, ₹200 (darkened for contrast)
    "#6E4B3A", // chocolate, ₹10
    "#6F7D24", // olive, ₹20
    "#A63D73", // magenta, ₹2000
    "#7A7D75", // stone, ₹500
    "#2A8075", // teal
  ],
};

export const dark: Palette = {
  ground: "#121A20",
  surface: "#1C262E",
  ink: "#EDE9E0",
  inkMuted: "#A3ADB5",
  line: "#EDE9E024",
  header: "#22313C",
  headerRaised: "#2E404D",
  onHeader: "#EDE9E0",
  headerAccent: "#C9B6EC",
  accent: "#B7A2DE",
  onAccent: "#1E1530",
  accentSoft: "#342A47",
  track: "#EDE9E014",
  scrim: "#05090C99",
  income: "#6CC495",
  danger: "#F2B8B5",
  warning: "#F0C36A",
  categories: ["#B39DDB", "#7DB8E0", "#E3C65A", "#C49A82", "#B8C46A", "#E08AB5", "#B9BCB4", "#6FC7BA"],
};
