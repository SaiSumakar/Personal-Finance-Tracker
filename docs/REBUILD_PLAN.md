# Trace: Rebuild Plan

Goal: rebuild the app on Drizzle with a clean, layered structure (modelled on AfterWord), fix every data-safety issue found in the audit, and make **adding a transaction take a couple of seconds** so time goes into understanding money, not typing it.

Principles:

1. **Capture in seconds.** Amount + category is a complete transaction. Everything else has a smart default.
2. **Few, meaningful insights.** Each screen answers one question. No wall of charts.
3. **Money is never wrong.** Integer paise, derived balances, validated imports, tests on every money path.
4. **Offline and private.** No network, no analytics SDKs, no accounts. The data stays on the phone unless the user exports it.
5. **Don't over-build.** One currency, flat categories, monthly budgets. Add more only when a real need appears.

---

## 1. Audit issues and how the new design removes them

| # | Problem in the current app | New design |
|---|---|---|
| 1 | Date filters drop the last day, and month boundaries are off by one in IST (UTC timestamps compared with `YYYY-MM-DD`) | `date` column holds the local day `YYYY-MM-DD`; every range is half-open `[start, end)` and built by one helper in `domain/dates.ts` |
| 2 | Money stored as floats; balances drift | `amount` is an INTEGER of paise with `CHECK (amount > 0)`; conversion happens only in `domain/money.ts` |
| 3 | Import puts balances wrong (merge never adjusts them; replace trusts the file) | **No stored balance.** Balance = opening + money in − money out, computed by one query. Nothing to drift |
| 4 | Migrations `001`–`004` never run; app starts on a broken DB | Drizzle-kit migrations + `migrate()` at startup; a failure shows an error screen with "Export raw data" instead of the app |
| 5 | `BEGIN`/`COMMIT` on a shared connection interleaves with other queries | Most writes become a single statement (thanks to derived balances). The few multi-row writes (import, merge category) go through one `withExclusiveTransaction` helper |
| 6 | Account edit reads then writes the balance | Balance is derived, so editing an account is one `UPDATE` |
| 7 | Validation gaps (archived accounts accepted, transfer with a category) | Zod schemas in the service + CHECK constraints in the table: both layers reject them |
| 8 | Errors wrapped twice, so the user sees a generic message | Typed errors (`ValidationError`, `NotFoundError`, `ConflictError`, `RepositoryError`) as in AfterWord; the store shows `error.message` |
| 9 | Hard delete of an account or category hits a raw FK error | Delete is offered only when the item is unused; otherwise Archive, or Merge (for categories) |
| 10 | DB copied to Google Drive by Android auto-backup; export is plaintext | `allowBackup: false`, an optional app lock, clear export warning, backup reminders |
| 11 | No tests | `scripts/check-*.mjs` (AfterWord pattern) over the domain functions and services |

---

## 2. Architecture

Same layers as AfterWord, trimmed to what this app needs. Dependencies point **downward only**:

```
app (routes)  →  features (screens, components, stores)  →  application (services)
                                                              ↓
                                         domain (types, money, dates, insights: pure TS)
                                                              ↑
                                         infrastructure (drizzle schema, repositories, backup)
```

- **domain** has no React, no Expo and no Drizzle. Pure functions = easy to test with plain Node.
- **application** services hold every business rule and validation. Screens never talk to repositories.
- **infrastructure** is the only code that knows SQL.
- **di/container.ts** wires repositories into services once, after the DB is ready (copied from AfterWord).

### Folder structure

```
src/
  app/                                  # expo-router routes, thin: import a screen, render it
    _layout.tsx                         # init DB → error screen or <Stack>; app lock gate
    (tabs)/_layout.tsx
    (tabs)/index.tsx                    # Home
    (tabs)/activity.tsx                 # Transactions list
    (tabs)/insights.tsx                 # Insights
    (tabs)/settings.tsx
    add.tsx                             # Quick-add sheet (modal route, deep link financetracker://add)
    transaction/[id].tsx                # View / edit
    accounts/index.tsx, accounts/[id].tsx
    categories/index.tsx
    budgets.tsx
    backup.tsx

  domain/
    money.ts                            # parse("1,250.5") → 125050, format(125050) → "₹1,250.50", sum
    dates.ts                            # today(), monthRange(day, cycleStartDay), addDays, half-open ranges
    entities/account.ts, category.ts, transaction.ts, budget.ts, settings.ts
    repositories/*.repository.ts        # interfaces (so services can be tested with fakes)
    insights.ts                         # pure: rows in → ranked insight cards out
    quick-entry.ts                      # pure: parse "250 swiggy", suggest category from history

  application/
    errors.ts
    transaction.service.ts              # validate (zod) → repo; undo support
    account.service.ts                  # create/rename/archive/delete-if-unused, balances
    category.service.ts                 # create/archive/merge/delete-if-unused
    budget.service.ts
    insights.service.ts                 # fetch aggregates → domain/insights
    backup.service.ts                   # export, import (validate → replace/merge)
    settings.service.ts

  infrastructure/
    database/
      db.ts                             # open, PRAGMAs, drizzle, migrate, withExclusiveTransaction
      schema/accounts.ts, categories.ts, transactions.ts, budgets.ts, settings.ts, index.ts
      migrations/                       # drizzle-kit output (never hand-edited)
      repositories/sqlite-*.repository.ts
    backup/
      file-io.ts                        # expo-file-system + sharing + document picker

  features/
    home/        screens/HomeScreen.tsx, components/(SafeToSpend, BudgetBar, InsightCard, RecentList)
    entry/       screens/QuickAddSheet.tsx, components/(AmountPad, CategoryChips, AccountPill, DateChips)
    activity/    screens/ActivityScreen.tsx, components/(DaySection, TransactionRow, FilterBar)
    insights/    screens/InsightsScreen.tsx, components/(PeriodSwitch, CategoryBreakdown, TrendChart)
    accounts/, categories/, budgets/, settings/, backup/
    */stores/*.store.ts                 # zustand: one per feature, calls services

  components/                           # shared UI: Sheet, Dialog, Button, Toast (undo), EmptyState
  theme/                                # colors (light/dark), spacing, typography, radius
  di/container.ts

scripts/check-*.mjs                     # Node tests (AfterWord pattern)
drizzle.config.ts, babel.config.js (inline-import .sql), metro.config.js (sql ext)
```

### Keeping screens fresh without refetch spaghetti

The current app has seven stores that refetch each other. Instead: one tiny `useLedgerStore` holds a `version` number. Every service write ends with `bumpVersion()`. Read hooks (`useHomeData`, `useActivity`, `useInsights`) re-run their query when `version` changes. One rule, no cross-store calls.

(Alternative: Drizzle's `useLiveQuery` with `enableChangeListener`. It's also fine, but it puts queries in components and skips the service layer, so I'd stick with the version counter.)

---

## 3. Data model (Drizzle)

IDs are **UUID text** (`expo-crypto` `randomUUID`, as in AfterWord). That makes backup merge trivial: same id = same record, so there is no id remapping (the old import's main source of bugs).

```ts
accounts
  id            text pk
  name          text not null, unique (COLLATE NOCASE)
  type          text enum('cash','bank','card','wallet') not null
  openingBalance integer not null default 0           // paise, may be negative (card debt)
  colorIndex    integer not null default 0   // index into the theme palette, so dark mode can lift it
  icon          text
  sortOrder     integer not null default 0
  archivedAt    integer (timestamp) null
  createdAt, updatedAt integer (timestamp)

categories
  id            text pk
  name          text not null
  kind          text enum('expense','income') not null
  colorIndex    integer not null default 0 CHECK (colorIndex BETWEEN 0 AND 7)
  icon          text
  sortOrder     integer not null default 0
  archivedAt    integer null
  createdAt, updatedAt
  unique(name COLLATE NOCASE, kind)
  -- no parent_id: subcategories are over-engineering for now

transactions
  id            text pk
  type          text enum('expense','income','transfer') not null
  amount        integer not null  CHECK (amount > 0)            // paise
  accountId     text not null → accounts.id  ON DELETE RESTRICT // expense: from, income: into, transfer: from
  toAccountId   text null     → accounts.id  ON DELETE RESTRICT // transfer only
  categoryId    text null     → categories.id ON DELETE RESTRICT
  date          text not null CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')  // local day
  note          text null
  createdAt, updatedAt
  CHECK ( (type='transfer' AND toAccountId IS NOT NULL AND toAccountId != accountId AND categoryId IS NULL)
       OR (type!='transfer' AND toAccountId IS NULL AND categoryId IS NOT NULL) )
  index(date), index(accountId), index(toAccountId), index(categoryId)

budgets
  id            text pk
  categoryId    text null → categories.id ON DELETE CASCADE   // null = overall monthly budget
  amount        integer not null CHECK (amount > 0)
  unique(categoryId)

settings  (key text pk, value text)   // typed keys, as in AfterWord
```

Decisions:

- **No `current_balance` column.** The balance query:
  ```sql
  SELECT a.id, a.openingBalance
    + COALESCE(SUM(CASE WHEN t.type='income'   AND t.accountId=a.id   THEN t.amount END),0)
    - COALESCE(SUM(CASE WHEN t.type IN ('expense','transfer') AND t.accountId=a.id THEN t.amount END),0)
    + COALESCE(SUM(CASE WHEN t.type='transfer' AND t.toAccountId=a.id THEN t.amount END),0)
  FROM accounts a LEFT JOIN transactions t ON t.accountId=a.id OR t.toAccountId=a.id
  GROUP BY a.id
  ```
  With indexes this is instant at personal scale (tens of thousands of rows).
- **Soft delete for transactions, kept a day.** Deleting sets `deleted_at`; "Undo" clears it, so the row keeps its id and `createdAt`. Every read goes through `notDeleted()` / `transactionColumns` (schema/transactions.ts), so the column never leaks into the app or a backup. When the app opens, rows deleted more than a day ago are removed for good. A paid repeating date only counts while its entry isn't deleted (partial unique index).
- **One app currency** (setting), formatted with `Intl.NumberFormat`. Per-account currencies add conversion questions nobody asked for.
- **The profile table becomes two settings** (`displayName`, `avatarUri`).
- **CHECK constraints are set once now.** Changing a CHECK later makes drizzle-kit rebuild the table (AfterWord hit this). That's acceptable here because there are no triggers.

`db.ts` (based on AfterWord's):
```ts
PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;
await migrate(db, migrations);

export function withExclusiveTransaction<T>(fn: (tx: Database) => Promise<T>) {
  return sqlite.withExclusiveTransactionAsync((txn) => fn(drizzle(txn)));  // own connection: nothing interleaves
}
```
Check the `withExclusiveTransactionAsync` and drizzle-on-txn behaviour against the Expo SDK docs before relying on it (AGENTS.md points at v57 docs, but the app is on SDK 58).

---

## 4. Quick entry: the core flow

Target: **amount + 1 tap** for the common case, under 3 seconds.

**Opening it**
- A big "+" button in the tab bar; the `financetracker://add` deep link; and an Android app-icon long-press shortcut "Add expense".
- The sheet opens with the amount pad already focused. No keyboard jump, no form scroll.

**The sheet, top to bottom**
1. **Type toggle** (Expense / Income / Transfer). Defaults to the last used type.
2. **Amount** on a custom keypad. It allows simple math (`120+80`) and shows the result live.
3. **Category chips**: the 6 most likely, ranked by how often you used them in the last 60 days, weighted toward the current time of day (lunch → Food) and recent use. The last chip is "More…", which opens the full grid. **Tapping a chip saves immediately** when the amount is valid.
4. **Account pill** (one line): the account last used with that category, otherwise the default account. Tap to change.
5. **Date chips**: Today, Yesterday, then a picker. Defaults to Today.
6. **Note** (optional, collapsed). Typing `swiggy` suggests the category used last time with that note. Learned from history, no extra table.

**After saving**: haptic tick, a toast "₹250 · Food · Undo", and the sheet resets for another entry (stays open on "Save & add another").

**Repeat**: long-press any transaction → "Add again today". This covers rent, recharges and subscriptions without a recurring engine.

All of the ranking and parsing lives in `domain/quick-entry.ts` (pure, tested).

---

## 5. Insights: answer questions, don't dump data

**Home** answers *"Am I okay this month?"*. Only:
- **Safe to spend today** = (budget − spent before today − repeating payments still due by the end of this month, late ones included) ÷ days left − spent today. Turns amber or red when over pace.
- **Budget bar** for the cycle, plus spent vs. **the same day last cycle** ("₹2,300 less than this point last month").
- **One insight card** (the highest-ranked one, see below).
- **Last 5 transactions** and the account balances row (collapsed).

**Insights tab** answers *"Where does my money go?"*:
- A period switch: Week / Month / Year (month follows the **cycle start day** setting, e.g. salary on the 25th).
- A category breakdown (bar list, tap → filtered Activity), the trend vs. previous periods, and income vs. expense with the **savings rate**.
- **At most 3 insight cards**, picked by `domain/insights.ts` from:
  - *Unusual*: a category more than 1.5× its 3-month average ("Shopping is 2× your usual").
  - *Recurring found*: the same note and a similar amount in ~monthly intervals ("Looks like Netflix: ₹649/month").
  - *Biggest expense* of the period.
  - *No-spend days* count.
  - *Savings rate* change vs. last period.
  - *Budget risk*: at the current pace you exceed the budget by day N.

  Each card has a score (size of deviation × money involved); only the top ones show. Cards with too little data (under 2 months of history) are hidden, not shown as zeros.

**Activity tab**: transactions grouped by day with day totals, month sections, search over notes, and filter chips (type, category, account). Tapping a category anywhere lands here pre-filtered.

---

## 6. UI and visual design

Chosen direction: **Banknote colors**. The decision sketch is `docs/design/home-sketch.html`; it is the composition reference for Home. Product facts live in `PRODUCT.md`.

### Idea

Trace borrows two things from Indian rupee notes:
- **One color per denomination**, which becomes one color per category, so you recognise a category by color the way you recognise a ₹500 note before reading it.
- **Calm security printing**, which becomes a quiet, exact, trustworthy surface.

It refuses the category default: white cards, a purple gradient balance card, and confetti.

### What the world supplies (and only this)

The layout, navigation and controls stay standard for each platform. The world lends four things:

| Contribution | Rule |
|---|---|
| **Palette** | Paper ground `#F4F1EA`, slate ink `#1E2A33` (text and the balance header), white surfaces for charts and lists. Category colors from the notes (approximate, tuned for contrast): lavender `#6B4E9B` (₹100), blue `#2E7DAF` (₹50), gold `#C9A227` (₹200), chocolate `#6E4B3A` (₹10), olive `#7F8F2E` (₹20), magenta `#A63D73` (₹2000), stone `#8C8F87` (₹500), teal `#2F8F83`. Income green `#1F7A4D`. Over budget: red `#B3261E` **plus a hatch pattern**. Expenses are shown in ink, never red: spending is normal, not an error. |
| **Type** | The system face (Roboto / SF Pro) through the platform text styles, so it follows the user's font size. **Tabular figures on every amount** (`fontVariant: ['tabular-nums']`), Indian digit grouping (₹1,42,380). Four sizes only: balance, title, body, label. Rank comes from weight. |
| **Density** | Calm. One idea per card, generous spacing, at most 5 rows before "See all". Detail is one tap away, never on screen by default. |
| **Signature move** | The **guilloche balance header**: a deep slate header with a very faint (≤16% opacity) security-print pattern drawn with `react-native-svg`, holding the total balance and the account chips. It's the only decorative element in the app; everything else is plain. |

Dark theme is a full scheme, not an inversion: slate ground `#121A20`, raised surfaces `#1C262E`, paper text `#EDE9E0`, and category colors lifted one step for contrast.

### Trust cues (built in, not claimed)

- **Exact numbers everywhere** that matters: full amounts with paise where they exist. Compact forms (₹28.4k) only on chart axes.
- **Hide balances:** an eye toggle on the header replaces amounts with `₹ • • • •` for use in public. The setting is remembered.
- **Privacy line:** "Stored only on this phone" in Settings and on the backup screen, with the date of the last export.
- **Lock state:** when the app lock is on, a small lock mark shows in the header.
- **No surprises:** every destructive action has Undo. Confirmation dialogs appear only for restore/replace.
- **Nothing gamified:** no streaks, badges, mascots or confetti.

### Screens

**Navigation:** four destinations (Home, Activity, Insights, Settings).
- **Android:** a Material 3 navigation bar plus one FAB for Add.
- **iOS:** a tab bar plus an Add button in the navigation bar.
- **Icons:** SF Symbols on iOS (`expo-symbols`, already installed) and Material Symbols on Android, behind one `<Icon name>` component.

| Screen | First viewport | Interaction |
|---|---|---|
| **Home**: "Am I okay this month?" | Guilloche header (total balance, account chips, spent vs. same day last month) → **Where it went** donut in category colors with a Week/Month/Year control → **Safe to spend today** card with budget meter → one insight card → last 5 transactions | Tapping a donut slice highlights it and opens Activity filtered to that category. Tapping an account chip opens the account. |
| **Add** (sheet) | Type toggle, a large amount with its own keypad, category chips in their colors, account pill, Today/Yesterday chips | Tapping a chip saves immediately. A snackbar with Undo follows. See section 4. |
| **Activity** | Search field, filter chips (period, type, category, account), a month total bar, a list grouped by day with day totals | Filters apply live. Swipe a row to delete (with Undo); long-press for "Add again today". |
| **Insights**: "Where does my money go?" | Period control, then: spending trend line (current period solid, previous dashed), category bar list, income vs. expense bars with savings rate, up to 3 insight cards | Every chart responds to the **filter sheet** (period, accounts, categories, type). A finger on the line scrubs a tooltip. Tapping a bar opens filtered Activity. Bars re-rank in place when filters change. |
| **Settings** | Grouped list: Accounts, Categories, Budgets, Backup & restore, App lock, Appearance, Currency, About | Platform-standard grouped lists and switches. |

### Charts

`react-native-gifted-charts` (already installed). Rules:
- Every chart has a title that answers a question ("Where it went", "Are you spending faster?"), not "Chart".
- **Never color alone:** segments carry labels or legend values, and over-budget bars carry a hatch.
- **A screen-reader summary for every chart:** each has an `accessibilityLabel` summary, e.g. "Food ₹8,920, 31%, largest category".
- **Hidden when data is thin:** a chart with too little data shows a one-line empty state ("Add a few expenses to see your trend"), never an empty axis.
- **Bounded:** at most 6 slices, with the rest grouped as "Other" and expandable.

### Motion

- **Timing:** 150–250 ms, used only to show a change of state (save tick, bar re-rank, sheet rise). No entrance choreography.
- **Reduced motion:** honours "Remove animations" (Android) and Reduce Motion (iOS) with a crossfade.

### States to design (not only the happy path)

- **First run:** a single "Add your first expense" with the keypad. Insights are hidden until there are 2 weeks of data.
- **Loading:** skeleton rows, not spinners.
- **Data edge cases:**
  - large amounts (₹12,50,00,000)
  - negative balances on credit cards
  - 0 transactions in a filter ("No transactions match these filters", with a Clear button)
  - long category and account names
  - font scale at 130%
- **Errors:** the DB error screen, import validation errors written in plain words, and an app-lock failure that falls back to the device PIN.

### Accessibility

- 48 dp / 44 pt touch targets.
- Platform text styles, so type follows the system font size.
- WCAG AA contrast for text, checked for every category color on both themes.
- Screen-reader labels on amounts ("minus 420 rupees, Food, today").

### Anti-goals

- **Fintech gradients:** no purple or neon gradient cards.
- **Glass on dark:** no glassmorphism or dark glowing dashboards.
- **Decoration:** no illustration-heavy empty states, and no guilloche anywhere except the balance header.
- **Clutter:** no screen with more than one hero number.

### Where it lands in the phases

- **Phase 0:** theme tokens (`src/theme`: colors for both schemes, category palette, type roles, spacing, radius), plus `<Icon>`, `<Amount>` (formatting, tabular figures, hide-balances), `<Sheet>`, `<Snackbar>`.
- **Phases 3–5:** the screens above.
- **Phase 7:** a finish review against the chosen sketch on a real device (light and dark themes, font scale 1.3), then record the final system in `DESIGN.md`.

---

## 7. Data safety and privacy

- **Backup v2 (JSON)**: `{ format: "trace-backup", version: 2, exportedAt, data: { accounts, categories, transactions, budgets, settings } }` with amounts in paise and UUID ids.
  - Validated with **zod** (already a dependency) instead of hand-written checks.
  - **Replace**: inside one exclusive DB transaction, delete everything, insert, run `PRAGMA foreign_key_check`, commit.
  - **Merge**: insert rows whose `id` doesn't exist yet. An account matched by name with a zero opening balance takes the backup's; if both have one, this phone's stays and Trace asks to check it.
  - A size limit on the picked file (e.g. 20 MB), and a preview of counts before applying.
- **No v1 migration**: the old app has no users and no data to keep, so its `finance.db` and v1 backups are not read. Trace starts fresh in `trace.db`.
- **Android**: `"allowBackup": false` in app.json. Instead, a monthly **backup reminder** (a banner on Home if the last export is more than 30 days old), plus export straight to a folder of the user's choice.
- **App lock** (optional setting): `expo-local-authentication`, biometric or device PIN on open and after 1 min in the background. One new dependency; worth it for a finance app.
- **Export warning**: "This file contains all your financial data unencrypted. Store it somewhere private."
- **No `console.log` of data** in release builds (one `log()` helper that no-ops when `!__DEV__`).
- **Startup**: if the DB fails to open or migrate, show an error screen with "Export raw data" and "Contact/report". Never render the app on top of a broken DB.

---

## 8. Testing (AfterWord pattern, no new framework)

`scripts/check-*.mjs` run with Node; `npm run check` runs them all.

| Script | Covers |
|---|---|
| `check-money.mjs` | parse/format, `0.1+0.2` cases, negative, max values, Indian grouping |
| `check-dates.mjs` | month ranges with cycle start day, IST late-night entries, leap years, half-open ends |
| `check-balances.mjs` | balance formula on a fixture ledger (expense, income, transfer both directions) |
| `check-quick-entry.mjs` | category ranking, note → category suggestion, `120+80` |
| `check-insights.mjs` | each card's trigger and threshold, ranking, the "not enough data" guard |
| `check-backup.mjs` | zod rejects bad files, export → replace round trip, merge idempotent (import twice = same data), failed import changes nothing |
| `check-services.mjs` | services with in-memory fakes: validation rules, archive/delete rules, undo |

SQL itself (the balance query, the CHECK constraints) gets verified by hand on a device or emulator with a seeded DB in the phase it lands.

---

## 9. Build phases

Work on a branch `rebuild`. Each phase ends with the app running and `npm run check` green.

| Phase | Scope | Done when |
|---|---|---|
| **0. Setup** | Drizzle + drizzle-kit, babel inline-import, metro `.sql`, `src/app` routes, theme tokens (section 6), `<Icon>`, `<Amount>`, `<Sheet>`, `<Snackbar>`, `di/container`, error screen | App boots on an empty migrated DB; an injected migration failure shows the error screen |
| **1. Domain** | `money.ts`, `dates.ts`, entities, repo interfaces, zod schemas, errors | check-money, check-dates pass |
| **2. Data** | schema, first migration, repositories, balance query, seed (Cash account + default categories), `withExclusiveTransaction` | Seeded DB on device; CHECK rejects a transfer with a category; balances right |
| **3. Capture** | Quick-add sheet, edit screen, delete + undo, account/category management (archive, merge, delete-if-unused) | Add an expense in ≤ 3 taps; check-quick-entry, check-services pass |
| **4. See** | Activity list + filters, Home (safe-to-spend, budget, 1 insight, recent), budgets | Totals match a hand-computed fixture month |
| **5. Understand** | Insights tab, `domain/insights.ts` cards | check-insights passes; cards hide with < 2 months of data |
| **6. Safety** | Backup export/import, allowBackup off, backup reminder, app lock | Export then replace gives identical data; import twice = no duplicates; a bad file changes nothing |
| **7. Polish** | Dark theme pass, haptics, empty states, accessibility labels, app shortcut, finish review vs. the chosen sketch, write `DESIGN.md` | Android + iOS device pass in light, dark and font scale 1.3 |

---

## 10. Later (only if users ask)

- **Recurring transactions**: built, see `REPEATING_PAYMENTS_PLAN.md`. Due payments wait for a tap instead of being created on app open.
- **Per-category budgets with rollover**, and savings goals.
- **CSV export** for spreadsheets.
- **Home-screen widget** with "Safe to spend" + quick add.
- **Split a transaction** across categories.

Deliberately **not** planned:
- **Reading bank SMS.** It needs `READ_SMS`, which Google Play rejects for most apps, and it's a privacy liability.
- **Multi-currency.**
- **Subcategories.**
- **Cloud sync.** It contradicts offline-only; the file backup covers device moves.

---

## 11. Ideas borrowed from other finance apps

- **Monefy**: one-tap category grid as the main input → our category chips with instant save.
- **YNAB**: "money left per day" framing → *Safe to spend today*.
- **Copilot / Rocket Money**: automatic subscription detection → *Recurring found* card (done offline from history).
- **Wallet by BudgetBakers**: templates → "Add again today" on long-press.
- **Apple Card / Google Pay**: spending compared with the same point last month → Home comparison line.
