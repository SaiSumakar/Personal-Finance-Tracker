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
| `header` / `onHeader` | `#1E2A33` / `#F4F1EA` | `#22313C` / `#EDE9E0` | Balance header, snackbar |
| `headerRaised` | `#2A3945` | `#2E404D` | Divider and pressed row in the header |
| `headerAccent` | `#C9B6EC` | `#C9B6EC` | "Undo" on snackbars |
| `accent` / `onAccent` | `#6B4E9B` / white | `#B7A2DE` / `#1E1530` | Primary action (Save, Add), selection only |
| `accentSoft` | `#ECE6F5` | `#342A47` | The selected pill (tab bar, pill tabs), selected chips, tonal buttons |
| `track` | ink at 6% | paper at 8% | The bed under pill tabs, search field, skeleton blocks |
| `scrim` | ink at 40% | near-black at 60% | Behind sheets |
| `income` | `#1F7A4D` | `#6CC495` | Income amounts, "on track" |
| `warning` | `#8A5300` | `#F0C36A` | Ahead of pace, the backup line in Settings (always with words) |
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
- **Rank comes from weight and size steps, not from more sizes.** Exception: the add and pay sheets' amount (48). Button labels are 15/20 weight 600.

## Space and shape

`src/theme/spacing.ts`: a 4-pt grid (`xs 4 · sm 8 · md 12 · lg 16 · xl 24 · xxl 32`), radii `sm 8 · md 12 · lg 16 · pill`, touch target and control height 48 (covers 44pt on iOS). Anything you choose between or press is a pill: buttons, chips, tabs, the tab bar, the search field. Containers (cards, groups, sheets) keep `lg` corners. Screens use `lg` side margins. Cards and groups are filled `surface` with `xl` (20) corners and no outline: the surface against the ground is the edge. Cards pad 20 (matching the corner), space their content `lg` apart, and sit `lg` apart from each other. No shadows (the floating tab bar is the only shadowed object, light theme only). Inside a sheet, grouped rows sit on a `track` fill instead of a border.

## Signature: the guilloche balance header

`BalanceHeader` (Home): a slate `header` card with a faint (16% opacity) concentric-ellipse security-print pattern in `react-native-svg`, holding the total balance, the hide-balances eye, "Spent ₹X this month" as plain text, and a foot that explains the total: "You have ₹X" beside "You owe ₹Y". With nothing owed it shows "3 accounts" over their names instead, since "You have" would repeat the total. The total counts every account, archived ones too (the sheet marks them "Archived"). When an active account is below zero, an amber line counts them: "1 account needs a check". The whole foot opens `AccountsSheet`, a vertical list split into "You have" and "You owe" (headings only when something is owed; the two add up to the total), so the card is the same height with 2 accounts or 20. An account opens Activity for the month, filtered to it; one marked "Check this" opens its own page. No comparison with last month here: Insights opens with that. **It is the only decorative element in the app.** Do not reuse the guilloche anywhere else.

## Components (`src/components`)

| Component | Notes |
|---|---|
| `Screen` | Large title, scroll body padded clear of the tab bar; tapping the open tab again scrolls to the top; Add entry point: title-row `+` on iOS, FAB above the tab bar on Android |
| `FloatingTabBar` | A pill bar with one `accentSoft` pill that glides between tabs: the leading edge runs ahead and the trailing edge catches up, so it stretches and settles. Each icon turns accent as the pill covers it. Press dip; reduced motion jumps |
| `controls.tsx` | `Button` (pill; filled = the one main action, tonal = secondary, outline = neutral, danger = red outline, dangerFilled = only the last tap of something irreversible; `busy` shows a spinner; `small` is 36 high for rows), `TextButton` (words only, 48 high; muted, or accent for yes), `IconButton` (round 48), `Chip` (pill, optional color dot or trailing icon; selected = `accentSoft` + accent edge), `Segmented` (pill tabs with the same liquid glide as the tab bar), `TextField`, `ListRow` (2-line subtitle, chevron unless `chevron={false}`, long-press as an accessibility action, `on` makes the row a switch, `warning` turns the subtitle amber with an icon), `Group`, `Card`, `Dot` |
| `Sheet` | Bottom sheet after AfterWord: only the handle and title drag it, so scrolling never closes it; rides the keyboard; footer slot keeps the main button pinned. `inline` for the add and pay routes (transparent modals; sheets with a text field need it), Modal otherwise |
| `PickerSheet`, `Calendar`, `DayOfMonthGrid` | One-choice lists in a sheet; a month grid for dates (future days only when picking a next date); days 1–28 for the month start |
| `Skeleton` (`Bone`, `CardSkeleton`, `RowsSkeleton`) | Shaped placeholders. First loads wait 180 ms so fast local loads never flicker; when a period, filter or search changes (`useFreshData` in `ledger.store`), the old numbers are hidden and skeletons show at once (`immediate`) until the new ones are on screen. Pulse is still under reduced motion |
| `Amount` | The only way money is shown |
| `AmountInput` | The big centred amount of the add and pay sheets |
| `DetailRow`, `DetailDivider` | Icon, label and value on one line; tappable ones open a picker. `active` tints a row that is switched on (Repeat) |
| `QuickPill` | A dashed pill that adds a ready-made expense in one tap (32 high, 48 to touch); quieter than every card |
| `Icon` | SF Symbols on iOS, Material Symbols on Android, one name per meaning |
| `Snackbar` | Slate bar with optional action; 6 s with an action, 5 s without, with a thin bar counting down; a finger on it holds it; swipe sideways to send it away; announced to screen readers (with one on, an action stays until used); sits above the Android FAB |
| `ColorPicker`, `EmptyState`, `HeaderAdd` | |

Charts (`src/features/insights/components`) are titled with the question they answer ("Are you spending faster?"), have a screen-reader summary, and respect hidden balances (`useMoney`).

## Insights

Answers "where does my money go?". The period tabs and filters come first because they control everything below them:

1. **Are you spending faster?** `TrendChart`: the total (the screen's hero number), a sentence against the period before, then running spend (solid, soft flat fill) against the last one (dashed). Drag to read values.
2. **Where it went** `CategoryBars`: bars on one scale, share, and the change from the period before. In the month view without an account filter, a tick marks the category's budget; over budget = red + stripes + words. A tap opens Activity on the same period, category and accounts.
3. **Are you keeping what you earn?** `FlowChart`: received and spent for up to six periods ending with the one on screen; its totals are the legend. A tap goes to that period. Hidden under a category filter, which covers spending only.
4. **Worth knowing**: up to three insights as compact rows. They are about this month across all accounts, so they show only for the current month without filters.

Comparisons are like for like (`sameStretch` in `domain/dates.ts`): a running period is measured against the same point of the one before, a finished one against all of it. With no earlier spending, changes are left out.

## Home

Answers "am I okay this month, and where is my money going?" in this order, one card each:

1. **Balance header** (the guilloche signature).
2. **Catch up** (only when days were missed): "Catch up on 4 days", what the gap means for the totals, then Catch up, or "I spent nothing". Closing it hides it for 2 days. See Catch up below.
3. **Quick cards**: up to four small dashed pills (32 high, 48 to touch, faint outline, muted text, no heading), one tap each to add a common purchase ("Chai ₹20") again for today. A convenience: they stay quieter than every card. Same note, category and amount on 3 different days in the last 30, used in the last 14; ranked by recency and time of day (`quickCards` in `domain/quick-entry.ts`). A tap shows a tick for 1.5 s (which also stops double adds) and a snackbar with Undo. The cards never reorder after a tap. No habits, no row; Settings → App → Quick cards on Home hides it.
4. **Safe to spend today**: this morning's even share of what is left of the budget, less what today already took ("left today"), in whole rupees, with repeating payments still due by the end of this budget month (late ones from earlier months too) set aside first ("After ₹18,000 of bills still due"), a budget bar with a tick where an even pace would be today (the pace verdict compares everyday spending with what the bills leave, so paying a set-aside bill doesn't change it), what's left of the budget, and the state as icon + words ("On track for the month", "Ahead of an even pace", "Bills still due are more than what's left", "Over budget by ₹X"). Without a monthly budget it is a tip to set one; closing the tip hides the card for good, here and after Catch up, until a budget is set. No number is guessed from past spending: that is what is usual, not what is safe.
5. **This week**: seven slim bars Monday to Sunday, today in accent, days ahead dashed, a daily average.
6. **Where it went**: Week / Month / Year pills, one stacked bar in category colors, then ranked rows (tap opens Activity filtered). Skeletons on every pill switch.
7. **Coming up**: repeating payments due in the next 30 days, late ones until they are settled, each with a date tile (amber once due). See Repeating payments below.
8. **One insight**, never the "monthly payments" one (Coming up already says it). Insight tone is a tinted chip with icon and word, never a side bar.

Individual transactions live in Activity, one tap away.

## Repeating payments

The person says what repeats, Trace suggests what it notices, and one tap records each payment. Nothing is added to the ledger without a tap. Rules live in `domain/repeating.ts`; the plan and its limits in `docs/REPEATING_PAYMENTS_PLAN.md`.

- **Coming up** (Home): one row a payment, however many are due. The tile holds the date, so the line under the name is only the amount and "Late", "Today", "3 due" or "In 15 days". Due ones come first and end in Skip (plain words) and a small tonal Paid (Received for income), each with Undo; a hairline separates them from what is ahead. A tap on any row opens the pay sheet to change the amount, account or date for this time, with "Use ₹15,500 from now on" once the amount differs.
- **Suggestions**: the last row of the Coming up card, under a hairline: a dashed tile and muted text, because it isn't a payment yet. One at a time, with Track and a small × (No thanks). While nothing is tracked, one row names them all, with Track all and Choose. A refused or deleted payment isn't suggested again.
- **Adding**: a Repeat row on the add sheet, Never by default, so everyday expenses take no extra taps. The note becomes the payment's name.
- **Paying by hand**: when the note names a repeating payment with an open date, "Counts as Rent, due 21 Dec" sits pinned above Save, so it shows while typing. On by default for new entries. Another amount adds "Use ₹X from now on", off by default.
- **Is this it?**: a system dialog when Paid finds an entry with that name that isn't linked. Away from Coming up, late reads "Was due 5 Dec".
- **When was Rent paid?**: a system dialog when Paid is tapped on a late one: its due date, or today. The day decides which month it counts in.
- **Was Rent part of your unrecorded money?**: a system dialog when Paid finds enough unrecorded money in that account from the due date on. Yes takes the payment out of it, so the balance doesn't move twice.
- **Managing**: Settings → Repeating payments, or All on Coming up: the average monthly cost, then You pay, You receive, Between accounts and Paused. A payment's sheet has Paid on top when it is due.

## Catch up

For someone who stopped logging for a while. Calm and factual: no streaks, no blame, no confetti. Rules and maths live in `domain/catch-up.ts`.

- **When**: after the person's usual quiet spell + 2 days (at most 10; 3 for new people). Today never counts as missed.
- **Days** (`CatchUpScreen`): a tab per missed day, then `Composer`: amount, note, and a category tap **adds to a list**. This differs from the add sheet on purpose: nothing is stored until "Save 4 · ₹1,009", which saves all or nothing with one Undo. The list survives closing the app. The account chip names the account every new entry gets (the one used most lately; a different choice holds for that day only); tapping an added entry changes its account. Payments that fell due (tracked ones, and ones that look monthly) and everyday purchases are `QuickPill`s and keep their own account.
- **Over 14 days** there are no day tabs or everyday purchases: only bills, big purchases and the balance check.
- **Does this match?** (`BalanceCheck`, optional): real balances against Trace's. What is missing can be saved in the Unrecorded category, split per budget month.
- **Unrecorded** money is a normal expense with a fixed category id (`UNRECORDED_ID`), kept out of quick cards and insights. Tapping it in Activity asks "What was this ₹1,200?" and takes remembered expenses out of it; the balance never moves. The add sheet offers the same when an expense is dated before a balance check.

## Below zero

Cash, wallets and banks can't really be below zero (cards and accounts that started as money owed can). Trace **never refuses** a payment for it: the payment happened, so it is Trace's balance that is off. Rules live in `domain/top-up.ts`.

- **The payment that crosses zero** asks in the add sheet (`TopUpQuestion`): "Paytm has ₹200, so this is ₹100 short". The person enters the full amount they really added, from three amounts (their own most used, filled up with ₹200, ₹1,000, ₹2,000) or typed, and the source shows as a chip. "Save both" stores the transfer and the payment with one Undo. Leaving it empty saves the payment alone.
- **An account already below zero** isn't asked about again. Home says "1 account needs a check" on the balance header and marks it "Check this" in the list (icon + words), and its page and the balance check say what is probably missing.

## Deleting everything

Settings has three groups, most used first and hardest to undo last: Money (Accounts, Categories, Budgets, Repeating payments), App (Theme, Quick cards on Home), Your data (Backup & restore, Delete all data). A new setting joins one of them rather than getting a heading of its own. Every row starts with a muted 22 icon; only Delete's is red. Theme is one row: the current choice as its subtitle, and three round icon buttons (phone, sun, moon) where other rows have a chevron. The backup reminder is the Backup row's own subtitle in amber.

Settings → Your data → Delete all data opens a page, not a dialog: it counts what will go, says what the app will look like after, and offers a backup. Its red-outline button opens a sheet that repeats the loss, says "This can't be undone." and holds the app's only filled red button, with Cancel under it. Afterwards the app opens on Home as at first launch.

## Motion and feedback

150–420 ms, only to show a change of state. Curves and durations live in `motion` (theme/spacing.ts); `components/motion` turns them into easings, `Reflow` and `useGrow`.

- Sheets rise 300 ms on a drawer curve and fall 200 ms ease-in. The handle drag runs on the UI thread; a fling or a third of the height closes. When the content changes height while open, the sheet glides 250 ms to its new size.
- Pill glide (lead spring 260 ms, trail 420 ms); press dip on the tabs and the Android Add button (spring 200 ms).
- Chart bars grow in and glide to new values 250 ms ease-out; the trend lines draw in from the left.
- Cards, rows and category chips that come or go fade (in 250 ms, out 150 ms) while their neighbours slide into place. A list's first render, a new period or a search draws at once.
- Snackbar fades in from below and counts down; swipe it away.

No entrance choreography. Reduced motion is honored (pills jump, sheets cut, bars and lists change at once).

Screens: the add sheet is the system keyboard (decimal pad for the amount, text for the note), never a custom keypad. Picking a category only selects it; Save saves. Activity puts search first and filters in a sheet, with removable chips for what is on. Search runs when typing pauses (250 ms); skeletons show from the first letter until the results are in. The list draws 40 rows and adds 15 more at a time as you scroll near the end.

## Voice

Plain, specific, calm. Say what happened and what to do: "Pick two different accounts.", "This account has transactions. Archive it instead to keep your history.", "Nothing on this phone was changed." No exclamation marks, no blame, no jargon. Privacy facts are stated, not claimed: "Stored only on this phone."

## Accessibility checklist

- Every pressable has a role and label (checked in Phase 7), every input a label.
- Touch targets ≥ 48.
- Contrast is enforced by `check-theme`.
- Verified on a device at 130% font: legends stack, rows wrap to two lines, nothing clips.
- States never rely on color alone (see Color rules).
- Sheets are modal (`accessibilityViewIsModal`); charts have summaries; the donut is hidden from screen readers in favor of its legend.

## Do not

- Add gradients, glass, glows or shadows to cards.
- Use red for ordinary spending.
- Put the guilloche or the accent color on anything decorative.
- Invent a control the platform already has.
- Show more than one hero number per screen.
