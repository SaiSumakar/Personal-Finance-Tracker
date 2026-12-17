# Trace design system

The visual system as built (Phase 7). Product facts are in `PRODUCT.md`; the rebuild plan in `docs/REBUILD_PLAN.md`; the chosen Home composition in `docs/design/home-sketch.html`.

## Direction: Banknote colors

Trace borrows two things from Indian rupee notes:

1. **One color per denomination → one color per category.** You recognise Food by its lavender before you read the word.
2. **Calm security printing → a quiet, exact surface.** One faint guilloche pattern behind the balance; everything else is plain.

It refuses the category default: purple gradient balance cards, neon on black, confetti, mascots.

The world supplies only palette, type, density and one signature move. Layout, navigation and controls are the platform's.

## Color

All tokens live in `src/theme/colors.ts`, one `Palette` per scheme. Every pair below is checked by `scripts/check-theme.mjs` (`npm run check`): text 4.5:1, chart marks and icons 3:1.

| Role | Light | Dark | Used for |
|---|---|---|---|
| `ground` | `#F4F1EA` paper | `#121A20` | Screen background |
| `surface` | `#FFFFFF` | `#1C262E` | Cards, lists, sheets, tab bar |
| `ink` | `#1E2A33` | `#EDE9E0` | Text, amounts, expenses |
| `inkMuted` | `#56636D` | `#A3ADB5` | Secondary text, inactive icons |
| `line` | ink at 12% | paper at 14% | Hairlines, borders, chart tracks |
| `header` / `onHeader` | `#1E2A33` / `#F4F1EA` | `#22313C` / `#EDE9E0` | Balance header, snackbar, lock screen |
| `headerRaised` | `#2A3945` | `#2E404D` | Account chips in the header |
| `headerAccent` | `#C9B6EC` | `#C9B6EC` | "Undo" on snackbars |
| `accent` / `onAccent` | `#6B4E9B` / white | `#B7A2DE` / `#1E1530` | Primary action (Save, Add), selection only |
| `accentSoft` | `#ECE6F5` | `#342A47` | Selected tab highlight |
| `income` | `#1F7A4D` | `#6CC495` | Income amounts, "on track" |
| `warning` | `#8A5300` | `#F0C36A` | Ahead of pace, backup reminder (always with words) |
| `danger` | `#B3261E` | `#F2B8B5` | Over budget, delete (always with stripes or words) |

**Category palette** (index stored as `colorIndex`, so dark mode can lift it):

| # | Note | Light | Dark |
|---|---|---|---|
| 0 | ₹100 lavender | `#6B4E9B` | `#B39DDB` |
| 1 | ₹50 blue | `#2E7DAF` | `#7DB8E0` |
| 2 | ₹200 gold | `#A07E12` | `#E3C65A` |
| 3 | ₹10 chocolate | `#6E4B3A` | `#C49A82` |
| 4 | ₹20 olive | `#6F7D24` | `#B8C46A` |
| 5 | ₹2000 magenta | `#A63D73` | `#E08AB5` |
| 6 | ₹500 stone | `#7A7D75` | `#B9BCB4` |
| 7 | teal | `#2A8075` | `#6FC7BA` |

Rules:
- **Expenses are ink, never red.** Spending is normal. Red means over budget or destructive.
- **Color never works alone.** Over budget = red + diagonal stripes + the words "Over budget". Ahead of pace = amber + a sentence. Insight tone = a colored bar + a word ("Heads up", "Good news", "Noticed").
- **Accent is scarce:** the Add button, Save, the selected tab, links. Not decoration.

## Type

System face (Roboto / SF Pro). Four roles in `src/theme/typography.ts`; sizes scale with the system font setting.

| Role | Size / line | Weight | Used for |
|---|---|---|---|
| `balance` | 34 / 40 | 700 | Screen titles, the one hero number per screen |
| `title` | 17 / 22 | 600 | Card titles, section headers |
| `body` | 15 / 20 | 400 | Row titles, sentences |
| `label` | 13 / 18 | 500 | Secondary text, chips, legends, small amounts |

- **Every amount uses tabular figures** (`tabular`), through `<Amount>`: exact Indian grouping (₹1,42,380), paise only when present, a true minus (−₹420), `+` and green for income, and "₹ • • • •" when balances are hidden.
- **Rank comes from weight and size steps, not from more sizes.** Exception: the add sheet's amount (44) and keypad digits (22).

## Space and shape

`src/theme/spacing.ts`: a 4-pt grid (`xs 4 · sm 8 · md 12 · lg 16 · xl 24 · xxl 32`), radii `sm 8 · md 12 · lg 16 · pill`, touch target 48 (covers 44pt on iOS). Screens use `lg` side margins; cards have `lg` padding and `lg` radius with a 1px `line` border, no shadows (the floating tab bar is the only shadowed object, light theme only).

## Signature: the guilloche balance header

`BalanceHeader` (Home): a slate `header` card with a faint (16% opacity) concentric-ellipse security-print pattern in `react-native-svg`, holding the total balance, the hide-balances eye, a lock mark when app lock is on, the pace line ("₹X less than this point last month"), and horizontally scrolling account chips. **It is the only decorative element in the app.** Do not reuse the guilloche anywhere else.

## Components (`src/components`)

| Component | Notes |
|---|---|
| `Screen` | Large title, scroll body padded clear of the tab bar; Add entry point: title-row `+` on iOS, FAB above the tab bar on Android |
| `FloatingTabBar` | From AfterWord: one gliding `accentSoft` highlight, icons cross-fade muted → accent, press dip; respects reduced motion; selection haptic |
| `controls.tsx` | `Button` (filled / outline / danger), `Chip` (optional color dot), `Segmented`, `TextField`, `ListRow` (2-line subtitle, chevron when tappable, long-press as an accessibility action), `Group` (rounded list with hairlines), `Card`, `Dot` |
| `Amount` | The only way money is shown |
| `Icon` | SF Symbols on iOS, Material Symbols on Android, one name per meaning |
| `Snackbar` | Slate bar with optional action; 6 s with an action, 3 s without; announced to screen readers; sits above the Android FAB |
| `Donut` | Decorative; the legend carries numbers and taps. Stacks above the legend at large font sizes |
| `ColorPicker`, `EmptyState`, `HeaderAdd` | |

Charts (`src/features/insights/components`): `TrendChart` (solid = this period, dashed = last; drag to read; screen-reader summary), `CategoryBars` (scaled to the largest; over budget = red + stripes + words). Cards always title charts with a question ("Are you spending faster?").

## Motion and feedback

150–250 ms, only to show a change of state: snackbar fade-in-down, tab highlight glide (spring), press dip. No entrance choreography. Reduced motion is honored (tab glide jumps). Haptics (`features/settings/haptics.ts`): success on save, medium impact on delete, selection on tab change. Nothing else buzzes.

## Voice

Plain, specific, calm. Say what happened and what to do: "Pick two different accounts.", "This account has transactions. Archive it instead to keep your history.", "Nothing on this phone was changed." No exclamation marks, no blame, no jargon. Privacy facts are stated, not claimed: "Stored only on this phone."

## Accessibility checklist

- Every pressable has a role and label (checked in Phase 7), every input a label.
- Touch targets ≥ 48.
- Contrast is enforced by `check-theme`.
- Verified on a device at 130% font: legends stack, rows wrap to two lines, nothing clips.
- States never rely on color alone (see Color rules).
- The lock screen is modal (`accessibilityViewIsModal`); charts have summaries; the donut is hidden from screen readers in favor of its legend.

## Do not

- Add gradients, glass, glows or shadows to cards.
- Use red for ordinary spending.
- Put the guilloche or the accent color on anything decorative.
- Invent a control the platform already has.
- Show more than one hero number per screen.
