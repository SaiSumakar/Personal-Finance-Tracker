<!-- Reviewer A: verbatim -->

# Audit of the pure calculation layer: money, dates, summaries, repeating, insights, catch-up, home, insights screens, budgets

Read-only. I changed nothing in the repo. My scratch scripts are in `C:\Users\Sai Sumakar\AppData\Local\Temp\claude\s\939795307307\scratchpad\agent-a\` (`t1.mjs` to `t7.mjs`). I ran them with the repo's `register-ts` loader.

Nothing I found is Critical or High. I found 4 Medium and 9 Low issues. The core arithmetic (minor units, half-open ranges, cycle maths, transfer exclusion, divide-by-zero guards) held up under exhaustive and fuzz tests. See the "Checked and correct" section.

## Findings

### ✅ DONE · 1. Medium: Overdue bills from an earlier cycle are left out of "bills still due" (Safe to spend and Budget at risk)
- **Where:** `src/domain/repeating.ts:334-338` (`billsDue` filters `due >= range.start`). It is called with the whole budget cycle in `src/application/repeating.service.ts:58-61`. It feeds `HomeScreen.tsx:284` (`budgetStatus`) and `use-insights.ts:18` (`buildInsights`).
- **Reproduction (confirmed by running code):**
  - Monthly "Rent" ₹1,000, start and `nextDue` 2026-11-28, unpaid. Today is 2026-12-21, start day 1.
  - `billsDue` returns only `[{due:"2026-12-28", 100000}]`, so ₹1,000.
  - `comingUp` returns `toPay` ₹2,000, and the 28 Nov date shows on Home as "Late".
  - A weekly ₹100 payment unpaid since 2 Nov: `comingUp` counts 8 dates, while `billsDue` for December counts 4.
- **Expected:** Home keeps late payments "until Paid or Skip, however late" (REPEATING_PAYMENTS_PLAN rule 4). The set-aside should include them, so both figures agree.
- **Impact:** Safe to spend today is too high, and the "bills" state and Budget-at-risk can be missed. This is wrong exactly when someone is behind on bills. The card says "of bills still due this month" while the Coming-up card on the same screen shows a bigger figure.
- **Fix:** In `billsDue`, drop the `due >= range.start` filter. Count open dates up to `range.end - 1`, which is the "still unpaid" figure. Or label the figure "due this month" and show the overdue amount separately.

### ✅ DONE · 2. Medium: A brand-new user is prompted to "catch up" on weeks before they started using the app
- **Where:** `src/features/catch-up/missed.ts:8-10`, which sets `windowStart = today-60` and `hasOlder = oldest < windowStart`. `src/domain/catch-up.ts:162-164` then does `first = before.length ? … : windowStart`.
- **Reproduction (confirmed on the pure function):** `missedDays({entries:[one entry dated 2026-12-21], windowStart: 2026-10-23, hasOlder:false, today:"2026-12-22", settledTo:null})` returns `{first:"2026-10-23", last:"2026-12-20", count:59, long:true}`. The card text is "Nothing is recorded from 23 Oct to 20 Dec, so your spending may look lower than it was."
- **Expected:** `null`. Nothing existed before the first entry.
- **Impact:** On day 2 of use, Home asks about 59 days that predate the app. It uses the "long" mode, and the balance check can then push a lump of "Unrecorded" expense (see #4).
- **Fix:** Start the gap no earlier than the oldest transaction date. For example, set `windowStart = max(windowStart, oldest)` when `oldest` is inside the window, or have `missedDays` take `oldest`.
- **Note:** I confirmed this on `missedDays`. I did not run the UI.

### ✅ DONE · 3. Medium: A comma-typed amount in three forms is read as thousands, so "12,50" becomes ₹1,250 (100×)
- **Where:** `src/domain/money.ts:41` (`parseMoney` strips every comma). It is used on raw text, with no `cleanAmountInput`, in `AccountFormScreen.tsx:51` (opening or current balance), `BudgetsScreen.tsx:94` (budget) and `RepeatingFormScreen.tsx:74` (repeating amount).
- **Reproduction (confirmed):** `parseMoney("12,50")` returns 125000 paise (₹1,250). `parseMoney("1,2,3")` returns 12300. Expected: reject, or read as 12.50 (the AmountInput path does `"12,5"` → 12.5).
- **Impact:** An account balance, budget or bill can be saved 100× too large with no warning. It only happens where a keyboard offers a comma as the decimal key.
- **Fix:** Run those three fields through `cleanAmountInput`, as the other amount fields do. Or make `parseMoney` accept a comma only in valid thousands groups.

### ✅ DONE · 4. Medium: "Budget at risk" treats an Unrecorded lump (and any one-off) as a daily spending rate
- **Where:** `src/domain/insights.ts:171-176`. `everyday` excludes only repeating-linked and recurring-detected entries. The other rules (`unusual` at :194 and `biggest` at :234) exclude `UNRECORDED_ID`. This one does not.
- **Reproduction (confirmed):**
  - ₹300 spent every day from 1 Sep to 21 Dec, budget ₹30,000: no risk insight.
  - Add one ₹20,000 expense dated 15 Dec in the Unrecorded category. The result is "At this pace you'll pass your ₹30,000 budget around 24 Dec." (score 2,647,142).
  - The real pace is ₹300 a day, so the month would end near ₹29,300 and stay inside the budget.
- **Impact:** A false warning after a balance check or catch-up. The same inflation applies to any large one-off purchase in the early days of a cycle, and the code comment only exempts regular payments.
- **Fix:** Exclude `UNRECORDED_ID` and, ideally, outliers from `perDay`. Alternatively, project from a median day or from the rate before the lump.

### ✅ DONE · 5. Low: The Insights tab shows "Looks like Netflix is a regular payment" for payments that are already tracked
- **Where:** `src/domain/insights.ts:215-229`. `buildInsights` does not exclude tracked or refused names (only `repeatSuggestions` does). `HomeScreen.tsx:255` hides the `recurring` kind, but `InsightsScreen.tsx:118` does not.
- **Reproduction (confirmed):** 4 monthly "Netflix" entries, all with `repeatingId:"p1"`, still produce the recurring insight. `repeatSuggestions` with `skip={"netflix"}` correctly returns 0.
- **Related:** The "About ₹X a month in total" line adds 28-day payments as if they were monthly (`insights.ts:218`). `monthlyCost` handles 28-day payments correctly (×30.4375/28).
- **Fix:** Filter tracked names out of `recurring`, or drop that kind on the Insights tab. Use `monthlyCost`-style normalisation for the total.

### ✅ DONE · 6. Low: Negative savings rate reads "You kept -151% of your income"
- **Where:** `src/domain/insights.ts:280, 286-290`.
- **Reproduction (confirmed):** The body text was "You kept -151% of your income last month, down from 89%."
- **Fix:** Use the FlowChart wording ("You spent X% more than came in"). That wording is correct at `FlowChart.tsx:395`.

### ✅ DONE · 7. Low: Detected payments in Catch up drift off by one to two days
- **Where:** `src/domain/insights.ts:146` (`duePayments`). It steps `last + k×gap` with a rounded average gap.
- **Reproduction (confirmed):** Rent on 31 Aug, 30 Sep, 31 Oct, 30 Nov. The predicted dates are 30 Dec, 29 Jan, 28 Feb, 30 Mar. The true month-end dates are 31 Dec, 31 Jan, 28 Feb, 31 Mar. The path is `repeating.service.fellDue`, for untracked suggestions only. Tracked payments use the exact series.
- **Fix:** For monthly chains, step by calendar month (clamped) instead of by a fixed number of days.

### ✅ DONE · 8. Low: `cleanAmountInput` can silently change an amount
- **Where:** `src/domain/quick-entry.ts:415-421`.
- **Confirmed by running:**
  - `"1.234.567,50"` becomes `"1.23"`.
  - `"1.2.3"` becomes `"1.23"`.
  - `"0,500"` becomes `"500"`.
- **By reading:** The field cleans on every keystroke. Typing "1,500" one key at a time becomes "1." then "1.5", and ends as "1.50" (₹1.50 instead of ₹1,500).
- **Impact:** The wrong value is visible in the field, so it is Low. It is a risk for people who use a comma as a separator.

### ✅ DONE · 9. Low: `minorToInput` returns garbage for negative input
- **Where:** `src/domain/money.ts:52-55`.
- **Reproduction (confirmed):** `minorToInput(-5)` returns `"0.-5"`, and `minorToInput(-125050)` returns `"-1250.-50"`.
- **Status:** Latent. The current callers pass `Math.abs` or positive values.
- **Fix:** Handle the sign in `minorToInput`.

### ✅ DONE · 10. Low: A category over budget can be hidden, and percentages may not add up
- **Where:** `src/domain/summary.ts:233-237` (`topSlices`) and `category-rows.ts:34,40`.
- **By reading:** A category that falls into "Other" (Home shows the top 6, Insights the top 8) loses its budget flag and tick. Per-row `Math.round` percentages can sum to 99% or 101%.

### ✅ DONE · 11. Low: Future-dated transactions are counted on some screens and not others
- **Status:** By reading, suspected.
- **Where:** Home "Spent this month" and the TrendChart total stop at today (`soFar`, `until`). "Where it went" (`WhereItWentCard.tsx:210`), the Insights bars and FlowChart use the whole period. Account balances include all dates.
- **Impact:** The add sheet caps dates at today (`EntrySheet.tsx:537`). So this only arises from a restored or merged backup that holds future dates. The figures then disagree.
- **Fix:** Reject future dates in `transactionInputSchema` and the backup parse, or filter consistently.

### ✅ DONE · 12. Low: FlowChart "You kept X%" with an account filter ignores transfers
- **Where:** `src/features/insights/components/FlowChart.tsx:342`, with data from `InsightsScreen.tsx:165-166`.
- **By reading:** For one account, money moved in or out by transfer is excluded. The percentage describes only income against expenses for that account.

### ✅ DONE · 13. Low: The savings-rate rule treats a month as complete one day late
- **Where:** `src/domain/insights.ts:268`. `history >= daysBetween(prev.start, today)` lets data starting on day 2 of the previous cycle count as a full month. The `known` rule at :192 is stricter (`p.start >= firstDay`).
- **Impact:** Negligible.

## Deliberate and documented choices that can still mislead

- **Linking a hand-typed bill to the oldest open date:** A hand-typed "Rent" entry dated today pays the oldest open date, even one months old (REPEATING_PAYMENTS_PLAN rule 6). Confirmed: `matchEntry` returned `due 2026-06-30` for an entry dated 21 Dec. This is documented, and the sheet shows "Counts as Rent, due …". It is only a concern if someone ignores that line.
- **Cycle start day 29-31:** It is silently clamped to 28 (`dates.ts:116`). It is documented in the UI text ("Days 29 to 31 aren't offered") and the settings schema allows only 1-28. I verified that 0, NaN and -3 fall back to 1. Not a bug.
- **Archiving an account:** It removes the account from Total balance (`AccountFormScreen.tsx:94`). The confirm dialog says so. Not a bug.
- **Unrecorded money:** It counts as spending in "Spent this month", Safe to spend and the Insights charts. Its category is excluded from `unusual` and `biggest`, but not from `budget-risk` (see #4).
- **Backup merge:** It skips records only by id. The same payments re-entered by hand under different ids would be duplicated. This is the documented "same id = same record" rule.

## Checked and correct (by running code)

- **Money and formatting:**
  - `formatMoney` matched an independent paise-based formatter on 200,000 random amounts up to ₹1 lakh crore, with no mismatch.
  - `parseMoney(minorToInput(n))` round-tripped for the same set.
  - `formatMoney` shows the true minus sign and `"₹0.05"` for 5 paise.
  - `parseMoney` rejects `"1e3"`, `"-5"`, `"0.001"`, `"."`, `""`, Arabic digits and amounts above the cap.
  - `parseMoney` accepts `"₹ 499"`, `"12."` and `".5"` correctly.
- **Dates:**
  - `cycleRange`, `previousCycleRange` and `cycleRange(range.end)` stayed contiguous for start days 1, 2, 15, 27 and 28 over 2023-2030, including leap-year 2024.
  - `daysBetween`, `addDays`, `toLocalDay(fromLocalDay())`, `isLocalDay`, `weekRange` (Monday start, 7 days) and `cycleSoFar` had 0 anomalies from 1999 to 2040. I tried 9 time zones with DST or odd offsets (Sao_Paulo, New_York, Lord_Howe, Kiritimati, Havana, Beirut, London, Kolkata, Apia). The only exception was Samoa's real skipped day, 30 Dec 2011.
  - `sameStretch` behaves correctly for short or long previous months, and for 28 or 29 Feb and 31 Dec in year mode.
- **Summaries:**
  - `sumOf`, `totals` and `spendingByCategory` count only expense and income, so transfers never count.
  - `topSlices` and `withBefore` add up exactly (the "Other" slice carries everything the named slices don't).
  - `axisTop` is correct for 0 up to 1e14. `cumulativeSpend` is correct for day and month buckets, with `until` before the start, inside and after the range.
  - `pace` caps at the previous cycle's end.
  - `budgetStatus`: `safeToday` never goes below 0, and spending today is not double counted. The over, bills, fast and ok states behave as specified. The last-day and spent-over-budget cases are correct. Zero-budget division cannot occur because the budget must be above 0.
- **Repeating:**
  - Monthly 31 Jan runs 31 Jan, 28 Feb, 31 Mar, 30 Apr and so on with no drift, over 15 occurrences.
  - 29 Feb yearly gives 28 Feb, 28 Feb, 28 Feb, then 29 Feb 2028. Every 28 days across a year end is correct.
  - `nextFrom` matched a brute-force oracle in 3,000 fuzz cases across units and intervals.
  - `comingUp` counts only expenses in `toPay` and adds each open late date once. `billsDue` ignores paused payments.
  - `monthlyCost`: weekly ₹100 gives ₹434.82, yearly ₹1,200 gives ₹100, every 28 days ₹299 gives ₹325.03.
  - `earlyDays` and the amount tolerance behave as documented. `resumeFrom` never goes back.
- **Catch-up and top-up:**
  - `splitByMonth` summed exactly to the input in 4,000 random cases. It also summed exactly for ₹999,999,999,999.99 over a year, stayed in range, and handled 1 paisa and 150 paise.
  - `splitOwed`: `have - owe` equals the total balance. `shortBy` returns 0 for debt accounts and for accounts already below zero.
  - `topUpAmounts` always returns 3 unique amounts.
- **Insights:** The `unusual` rule compares like for like (same day count) and excludes Unrecorded. Division by zero is guarded everywhere I looked (usual, earned, elapsed, total, max, before).
- **Hidden balances:** `Amount` and `useMoney` hide values and accessibility labels.
- **Account balances:** The SQL (opening + income - expense ± transfers) matches the plan.

## Not checked

- **Reading only:** I read the application services and repositories only where they feed these figures. I did not audit `transaction.service`, `repeating.service` or `backup.service` write paths (pay, skip, undo, merge) or the SQLite harness checks. Another reviewer should cover those.
- **Not run:** I did not run `npm run check` or the existing `scripts/check-*.mjs`. I did not run the UI, `EntrySheet` or Catch-up component logic, or the Activity feature totals.
- **Backup:** `planMerge` and `parseBackup` were read in full but not fuzzed.
- **Time zones:** DST was tested on pure date functions only. Cross-time-zone travel (a changed `createdAt` day against a stored date) was not tested.

---

<!-- Reviewer B: verbatim -->

# Data-integrity audit report (read-only; nothing in the repo was changed)

Branch `rebuild`. I ran the real services and repositories on real SQLite using the project's harness, which mimics the second Expo connection with foreign keys off. The existing `npm run check` passes, all 15 scripts. My throwaway scripts are in `C:\Users\Sai Sumakar\AppData\Local\Temp\claude\s\939795307307\scratchpad\agent-b\` (`lib.mjs`, `t1.mjs` to `t10.mjs`).

**Headline: no Critical or High findings.** Balance maths, export→replace round trip, merge idempotence, the duplicate-payment guard and atomic failure all hold. The weaknesses are a few Medium and several Low edge cases, mostly where a service trusts its caller or a flow loses something silently.

Each finding says CONFIRMED (I ran code), READ (by reading only) or SUSPECTED.

---

## Medium

### ✅ DONE · M1. Undo of "sorted out unrecorded money" can leave rows pointing at a deleted category, and the phone's own backup then fails to restore
- **Where:** `src/application/transaction.service.ts:116-125` (`undoTake`) writing through `src/infrastructure/database/repositories/sqlite-transaction.repository.ts:42-52` (`apply`, which runs in an exclusive transaction with foreign keys off).
- **Repro (CONFIRMED, `t7.mjs`):**
  1. `recordUnrecorded` ₹50 in account Cash.
  2. `takeFromUnrecorded` all of it into Food. The Unrecorded category is now unused.
  3. `categoryService.delete("unrecorded")` succeeds, because `canDelete` is true.
  4. `undoTake(taken)` succeeds.
- **Actual:**
  - `PRAGMA foreign_key_check` returns a row: a transaction whose `categoryId` is `unrecorded`, which no longer exists.
  - `backupService.export()` still writes a file, but `preview(text)` of that file throws "The backup is damaged: a transaction points at a missing account or category."
- **Expected:** Undo re-checks references, or re-creates the category through `ensureUnrecorded`. Failing that, the undo is refused.
- **Impact:** The user's own export becomes unrestorable. The window is the snackbar lifetime, so it is rare, but the result is silent corruption of backups.
- **Fix:** In `undoTake`, call `ensureUnrecorded()` and `checkReferences` before `apply`. More generally, have `apply` verify the foreign keys of rows it re-adds, because foreign keys are off inside exclusive transactions.

### ✅ DONE (warning shown before the merge) · M2. Merging a category silently deletes its budget
- **Where:** `src/infrastructure/database/repositories/sqlite-category.repository.ts:60-62`. It is only explained in a code comment. The dialog at `CategoryFormScreen.tsx:162-168` says "Everything … moves", with no mention of budgets.
- **Repro (CONFIRMED, `t5.mjs`):** Fuel has a budget of ₹7.77. Merge Fuel into Transport, which has no budget. The budget list afterwards contains neither.
- **Actual:** Fuel's budget is gone. Transport gets none, even though it now holds Fuel's spending.
- **Expected:** If the target has no budget, either move the source budget across or add the two amounts, or at least warn in the dialog.
- **Impact:** The user's budget limits disappear without a message. A category with a budget now has a spending history but no limit.
- **Fix:** Move or sum the budget when the target has none, and mention the budget in the confirm text.

### ✅ DONE (wording: "Last exported") · M3. "Last backup" date and the reminder are set even if nothing was saved (SUSPECTED / READ)
- **Where:** `src/features/backup/screens/BackupScreen.tsx:41-44` and `src/infrastructure/backup/file-io.ts:17-21`.
- **Behaviour:** `lastBackupAt` is written as soon as `Sharing.shareAsync` returns.
  - On Android that promise does not tell whether the user picked a destination or dismissed the sheet.
  - The cache copy is deleted in `finally`, immediately after the call returns.
- **Impact:**
  - The screen can say "Last backup: today", and the 30-day reminder is suppressed, after the user cancelled the share sheet.
  - If a target app reads the file lazily, the file may already be deleted.
- **Not verified:** I could not run the Android share flow, so how the expo-sharing promise resolves is unconfirmed.
- **Fix:** Treat the date as "exported" only if the platform reports a completed share. Otherwise label it "Export started", or delay deleting the cache file.

---

## Low

### ✅ DONE · L1. A large ledger can be exported but not restored
- **Where:** the 20 MB limit `MAX_BACKUP_BYTES` (`src/domain/backup.ts:21`) is enforced only in `file-io.ts:34`. `BackupService.export` has no check (`src/application/backup.service.ts:306-311`).
- **Repro (CONFIRMED, `t9.mjs`):** About 444 bytes per transaction, so about 47,000 transactions reach 20 MB. A 42,000-transaction export was 17.3 MB.
- **Impact:** A heavy multi-year user gets an export that the picker later refuses with "too large to be a Trace backup".
- **Fix:** Raise the limit, or drop the `null, 1` indentation, which shrinks the file a lot. Warn or fail at export time.

### ✅ DONE · L2. The Replace confirmation understates what is lost (READ)
- **Where:** `BackupScreen.tsx:66-69`.
- **Behaviour:** The strong warning appears only when `hereHasTransactions` is true. With zero transactions but custom accounts, budgets or repeating payments, the text says "This phone's starter data will be replaced", and the button is not styled as danger.
- **Fix:** Base the warning on any non-default data. `counts()` already has the numbers.

### ✅ DONE · L3. The backup validator accepts files the app would never produce (CONFIRMED, `t4.mjs`)
- **Where:** `src/domain/backup.ts:93-124`. Replace accepted each of these:
  - an expense transaction using an income category, and the reverse;
  - a budget on an income category;
  - a budget whose id is not its category id, which can later collide with `BudgetRepository.upsert` on a unique-constraint error;
  - duplicate setting keys;
  - `cycleStartDay=99` (it falls back to 1 on read);
  - `createdAt: null`, which becomes 1970;
  - zero accounts, so after restore the app has no account to add to.
- **Rejected correctly:** duplicate account names that differ only by case, and two budgets for one category. The error is the generic "restore failed", and the data is unchanged.
- **Impact:** Only crafted or hand-edited files. Kind mismatches would distort category and expense totals.
- **Fix:** Add refinements: category kind must equal transaction type, budget id must equal categoryId or `overall`, at least one account, unique setting keys, and createdAt must not be null.

### L4. Several service methods trust the caller's arguments (CONFIRMED, `t2.mjs`, `t5.mjs`, `t10.mjs`)
The UI passes valid values today, so this matters only if a screen changes.
- `RepeatingService.skip` (`repeating.service.ts:206-211`) accepts any `due >= nextDue`. `skip(id, "2027-03-21")` while 21 Nov was the oldest open date moved `nextDue` to 2027-04-21 and silently dropped 21 Nov and 21 Dec.
- `RepeatingService.pay` / `settle` (`:188-198`, `:250-260`) accept a date that is not in the series. Paying `2026-12-22` created a transaction linked to a phantom date, while 21 Oct stayed open, so a double payment is possible.
- `TransactionService.create` / `update` accept a `link` of any type. An income transaction was linked to an expense repeating payment, and a link to a skipped date was accepted.
- `RepeatingService.setPaused(id, false)` on a payment that is not paused moves `nextDue` forward to today's next date, silently skipping late dates (`:165-170`).
- `takeFromUnrecorded` (`transaction.service.ts:88-113`) does not de-duplicate `ids`. Passing the same unrecorded id twice with a doubled amount changed the balance by an extra −₹12.33, because the original was removed once but counted twice.
- **Fix:** Validate that `due` is the oldest open date or in the series, that the link type matches, that ids are unique, and that the payment is actually paused before resuming.

### ✅ DONE · L5. Future-dated transactions change the balance immediately
- **Where:** the balance SQL at `sqlite-account.repository.ts:42-58` has no date cut-off. `day` in `schemas.ts:19` has no upper bound.
- **Repro (CONFIRMED, `t1.mjs`):** A transaction dated 2027-06-01 and one dated 9999-12-31 were accepted, and the balance dropped now.
- **Impact:** The UI blocks future dates (`max={today}`), so only backups or direct service calls can create them. If one gets in, the balance shows it as already spent. This is the documented "balance = all rows" design, but it can mislead.
- **Fix:** Cap dates in the schema, or exclude or flag future rows.

### ✅ DONE · L6. Safe-to-spend ignores overdue bills from before the current budget month (READ)
- **Where:** `src/domain/repeating.ts:137-141` (`billsDue` filters `due >= range.start`).
- **Behaviour:** A rent bill that is overdue from last month is not reserved. If the person pays it "Today" (the alternative is "On its due day"), the money leaves this month's spending, but the bill was never subtracted from Safe to spend.
- **Related doc:** `REPEATING_PAYMENTS_PLAN.md` says "the day decides which month it counts in", so it is partly deliberate. It can still overstate safe spend.

### ✅ DONE · L7. A category's kind can be changed while it has a budget (CONFIRMED, `t5.mjs`)
- **Where:** `src/application/category.service.ts:316-318`. `inUse` checks only transactions and repeating payments.
- **Behaviour:** The budget stays attached to what is now an income category, hidden from the Budgets screen. It reappears if the kind is switched back.
- **Fix:** Block the kind change, or remove the budget.

### ✅ DONE · L8. Restore of a deleted transaction (Undo) resets its `createdAt` (READ, `transaction.service.ts:154`)
The row jumps to the top of its day, because the list sorts by `date, createdAt, id`. `createdAt` has one-second resolution, so entries made in the same second sort by random UUID. Cosmetic.

### ✅ DONE · L9. Merging a backup can change an existing account's balance without warning (READ)
- **Where:** `src/domain/backup.ts:241-247`. When the account here has `openingBalance === 0`, it takes the backup's opening balance. The warning `toCheck` is raised only when both are non-zero.
- **Impact:** If the phone's Cash is zero but already holds history, its balance silently shifts by the backup's opening amount. The merge message does not flag it.

### L10. Replace drops `ignoredRepeats` and `catchUpDraft` (CONFIRMED, `t3.mjs`)
These are deliberately left out of backups (documented for `ignoredRepeats`). After a restore, repeating suggestions you refused or deleted may come back, and a catch-up draft is lost.

### ⏸ LEFT AS IS (owner's decision: the split is right when saved; it only drifts if the month start day changes later) · L11. Unrecorded money is split using the cycle start day in force at save time (READ, `src/domain/catch-up.ts:175-188`)
If the month start day is changed later, the stored dates (the last day of the old budget month) fall into a different month, so the per-month fairness no longer holds.

### ✅ DONE · L12. Balance check on a card in credit cannot be entered correctly (READ, `src/features/catch-up/components/BalanceCheck.tsx:238-241`)
For an "owing" account (any card) the typed amount is always read as owed. A card genuinely in credit (positive balance) cannot be entered. If the person types an owed amount, the difference is recorded as unrecorded spending.

### L13. Export reads six tables in separate statements, not one transaction (READ, `sqlite-backup.repository.ts:47-58`)
A write between the SELECTs could give an internally inconsistent file. This is unlikely, since the screen is busy during export.

### L14. `PRAGMA busy_timeout` is set only on the main connection (SUSPECTED, `db.ts:21-26` vs `:54-60`)
The exclusive connection opens fresh. If it overlaps a main-connection write, it could fail at once with "database is locked" instead of waiting. I could not reproduce this without a device.

### L15. Date CHECK is looser than the validator (READ)
`transactions.ts:41` and the repeating table use `[0-1][0-9]-[0-3][0-9]`, which accepts `2026-19-39`. The zod and backup validators reject it, so this is only defence in depth.

---

## Checked and found correct
- **Balance SQL** (`sqlite-account.repository.ts:42-58`), verified by running it:
  - opening balance, income, expense, and a transfer on both sides;
  - archived accounts stay in `balances()` and are excluded only from Home's total;
  - a negative opening balance works.
- **Changing a transaction** (`t1.mjs`): the balance is exact after each of these edits.
  - expense → income;
  - moving it to another account;
  - income → transfer;
  - delete, then restore.
- **Restore twice:** the second restore fails with a primary-key conflict and creates no duplicate.
- **Archived references:** new entries cannot use an archived account or category, and an edit may keep its own.
- **Atomic writes:** `createAll` with a bad entry saves nothing; `apply` with a CHECK failure on the second row rolls back the first.
- **Validation:** floats, NaN, over-maximum amounts and invalid dates (2026-02-30, 0001-01-01) are rejected.
- **Double Paid:** the second Paid throws "already sorted out" and creates no second transaction (CONFIRMED).
- **Undo:** Undo twice is harmless. Undo after the user deleted the transaction is harmless. Undo restores the amount changed by "Use … from now on".
- **Paying early, late and out of order, then listing dues:** these behaved as the plan describes.
- **Edits to a linked transaction:** changing its note, date or amount keeps the link; changing its type drops it.
- **Edits to a repeating payment:** a name change, new dates, or an archived account behave correctly.
- **Deleting a repeating payment:** past transactions stay and their links are cleared.
- **Skip:** Skip then Undo works, and a second skip of the same date is refused.
- **Pause and resume:** this works and gives no backlog.
- **Auto-linking rules** match the plan:
  - early window of 6 days links;
  - 24% amount tolerance links, 26% does not;
  - the note is matched ignoring case and spaces;
  - `createAll` links two entries to successive dates;
  - the same link twice is refused atomically.
- **Restore (Undo) with a link:** it keeps the link unless the date was re-paid meanwhile, in which case it comes back as a plain transaction.
- **Backup round trip** (`t3.mjs`):
  - accounts, categories, transactions, repeating payments and budgets are identical after export then Replace, including archived items, a negative opening balance, links, a paused payment and a 29 Feb yearly payment;
  - balances are the same;
  - settings are restored apart from the documented exclusions;
  - re-export equals the first export;
  - merging the same file twice adds nothing.
- **Failed Replace** (duplicate names, duplicate budgets): "Nothing on this phone was changed", and the data was unchanged.
- **Category merge** moves transactions and repeating payments and clears the budget by hand.
- **Delete-all:** `reset()` gives 1 account, 19 categories, 0 of everything else and default settings.
- **Settings:** `cycleStartDay` 0 and 29 are rejected, and garbage or out-of-range stored values fall back to 1.
- **Migration** from schema step 2 to 4 on existing data: rows survive with null link columns.
- **Repeating dates fuzz** (`t8.mjs`): `nextFrom` against a brute-force series gave 0 mismatches over 1.87M probes in each of Asia/Kolkata, America/Sao_Paulo and Pacific/Auckland. It covered month-ends, 29 Feb, year steps of every 1–365 and year-end crossings. A 26-year-old daily payment evaluates in about 26 ms.
- **`splitByMonth`:** the parts add up exactly, whole rupees, remainder in the last part.
- **Undo of unrecorded money** returns the balance and unrecorded total exactly.

## Could not check
- Real expo-sqlite behaviour: the second connection's foreign-key setting, busy timeout, and the real drizzle expo migrator. I used the harness's emulation and ran the SQL migrations directly.
- The Android share-sheet and file-picker behaviour (M3).
- UI-only paths: Alert flows, snackbar timing, and whether any screen can pass the odd arguments from L4.
- Home, Insights and summary arithmetic, and the quick-entry and catch-up detection heuristics beyond the data-writing parts. Those belong to other areas.

---

<!-- Reviewer C: verbatim -->

# Audit report, area C: what the user sees and does

Read-only. Nothing in the repo was changed. Throwaway scripts are in `C:\Users\Sai Sumakar\AppData\Local\Temp\claude\s\939795307307\scratchpad\agent-c` (t1 to t5.mjs), run with the repo loader.

I read every line of src/features/{entry,activity,catch-up,repeating,ledger,home,insights,budgets,settings,shared,accounts,categories,backup}, src/app and the Amount, AmountInput, Calendar, Snackbar and Sheet components. I also read the domain and application code they call, and both docs.

"CONFIRMED (run)" means I ran the real logic. "CONFIRMED (read)" means I traced the exact code path. No device or UI run was possible.

## Findings

### ✅ DONE · 1. Safe to spend ignores overdue bills from earlier months while Coming up counts them. Medium
- **Where:** src/domain/repeating.ts:137-141 (`billsDue` keeps only `due >= range.start`), used at src/features/home/screens/HomeScreen.tsx:49,66. Compare `comingUp` at repeating.ts:128 and ComingUpCard.tsx:64.
- **Repro (t1):** rent ₹15,000 monthly, started 28 Nov, never paid, today 21 Dec, no income.
  - Coming up says "₹30,000 to pay in the next 30 days" (the 28 Nov date marked Late, plus 28 Dec).
  - Safe to spend sets aside only ₹15,000 ("After ₹15,000 of bills still due this month"). Budget ₹30,000, spent ₹10,000: safe today is ₹454.
  - Setting aside both bills gives ₹0 and state "bills".
- **Expected:** a late bill still has to be paid, and paying it books it into this month (a late Paid asks for a date, default today). It should be set aside too, or the label should say it is excluded.
- **Impact:** the headline daily allowance is too high by (overdue bills ÷ days left). It shows a different bills figure from the card below it.
- **Fix:** `billsDue` should include open dates before `range.start` (all open dates up to the cycle end). Alternatively show "plus ₹X late" on the card.

### ✅ DONE · 2. Home pace state flips from "On track" to "Ahead of an even pace" just by paying a fixed bill. Medium
- **Where:** src/domain/summary.ts:113-114 and :124 (`spent > budget*elapsed/length`).
- **Repro (t5):** budget ₹30,000, 5 Dec, rent ₹15,000, other spending ₹800.
  - Rent unpaid and set aside: safe today ₹525, state `ok`, "On track".
  - Rent paid on the 1st: safe today still ₹525, state `fast`, amber meter, "Ahead of an even pace for the month".
- **Expected:** a bill that was already set aside should not change the pace verdict. The Insights "budget at risk" rule already excludes repeating payments from the rate (insights.ts:172); Home does not.
- **Impact:** a false amber warning for roughly the first half of every cycle once rent or an EMI is paid early.
- **Fix:** compare `spent − paid repeating bills` with the pace share of `budget − fixed bills`, or drop the `fast` state when safeToday is healthy.

### ✅ DONE · 3. "Total balance" silently excludes archived accounts. Medium (deliberate, documented only in a confirm dialog)
- **Where:** HomeScreen.tsx:43 (`accountService.list()` is active-only), BalanceHeader.tsx:42, AccountsSheet. The dialog text is at AccountFormScreen.tsx:190.
- **Repro (t3):** Cash ₹1,000 plus Bank ₹49,000, then archive Bank. Home total drops from ₹50,000 to ₹1,000. The same user sees ₹49,000 under Archived on the Accounts screen.
- **Impact:** the headline figure is not "all my money", with no label on Home saying archived accounts are left out. The user is only told once, at archive time.
- **Fix:** label it ("Total balance, active accounts"), or add an "N archived · ₹X not counted" line when archived balances are non-zero.

### ✅ DONE · 4. Balance check cannot express a card in credit, and the correction it writes is wrong. Medium
- **Where:** BalanceCheck.tsx:41-44 (`owed = isOwing(account)`, `real = -entered`), top-up.ts:16 (`isOwing` is true for every card regardless of sign).
- **Repro (t4):** a card Trace shows at +₹500 (overpaid or refund). The field is always "What you really owe now".
  - Typing 500 (the user has ₹500 credit): real = −₹500, missing = ₹1,000, so "₹1,000 not recorded". Save writes a ₹1,000 Unrecorded expense, and Trace's balance becomes −₹500 instead of +₹500.
  - Typing 0 gives "₹500 not recorded".
- **Expected:** a credit should be enterable, or the correction refused.
- **Impact:** a wrong Unrecorded expense that inflates "Spent" and the month totals.
- **Fix:** when `account.balance > 0` on a card, label the field "Real balance (credit)" and use `real = +entered`. Otherwise add a "this is a credit" switch.

### 5. The "Other" slice opens Activity with no category filter. Medium
- **Where:** src/features/insights/category-rows.ts:244 passes `categoryId: null`. src/features/activity/open-activity.ts:19-21 only sets the param when truthy.
- **Repro:** Home "Where it went" or Insights, tap the grouped "Other ₹4,200" row (shown when more than 6 categories). Activity opens for the period showing all categories, income and transfers.
- **Expected:** only the grouped categories, or at least a notice.
- **Impact:** the amount tapped does not match the list or the Spent total shown, so it looks wrong. Not reproduced at runtime, only traced.
- **Fix:** disable the tap on "Other", or pass the grouped category ids (the Activity link accepts one id today, so extend it).
- **Verified by:** CONFIRMED (read).

### ✅ DONE · 6. Categories can be merged INTO "Unrecorded", and merging silently drops the merged category's budget. Medium (merge into Unrecorded) / Low (budget)
- **Where:** CategoryFormScreen.tsx:73-90 (siblings include Unrecorded). category.service.ts:67-72 has no guard. sqlite-category.repository.ts:62 deletes the budget.
- **Repro (t3):** merge Food (budget ₹10,000, a "Lunch" expense) into Unrecorded.
  - "Lunch ₹300" now appears in `transactionService.unrecorded()` and in Activity as "What was this?".
  - It is excluded from insights, quick cards and Add again.
  - Food's budget row is gone. The dialog says only "Everything moves… can't be undone".
- **Impact:** real, categorised spending becomes "money nobody can place". It is offered to Add-sheet and Paid flows as money to take from, which could reduce a later genuine expense's counted amount.
- **Fix:** hide or refuse `UNRECORDED_ID` as a merge target, and mention the dropped budget in the merge dialog.

### ✅ DONE · 7. "Last backup" is recorded when the share sheet closes, not when a file was saved. Medium
- **Where:** BackupScreen.tsx:297-298. file-io.ts:17-22 returns true after `shareAsync` resolves.
- **Impact:** `shareAsync` resolves whether the user saved or dismissed, so Settings shows "Last backup 21 Dec", the reminder clears, and Delete all data says "your last backup was…". This is false assurance for a financial app.
- **Fix:** word it "Backup shared" or "Export started", or have the user confirm. A reliable save signal needs the system file picker or `StorageAccessFramework`.
- **Verified by:** CONFIRMED (read), expo-sharing behaviour assumed, not run.

### ✅ DONE · 8. Replace warning is mild when the phone has data but no transactions. Low to Medium
- **Where:** BackupScreen.tsx:322-324, 381. `hereHasTransactions` is computed at backup.service.ts:88.
- **Repro:** the phone has accounts with opening balances, budgets and repeating payments but zero transactions. Replace shows "This phone's starter data will be replaced", a non-danger button, and no counts.
- **Impact:** the user's accounts, opening balances, budgets and repeating payments are lost, and the screen calls them "starter data".
- **Fix:** base the warning on any non-default data (accounts other than the seed, budgets, repeating payments).
- **Verified by:** CONFIRMED (read).

### ✅ DONE · 9. Query failures show stale data or nothing, and Home swallows errors. Low to Medium
- **Where:** ledger.store.ts:28-30 sets `{...r, stamp, key, error}`, keeping old `data` while adopting the new `key`. HomeScreen.tsx:34-35 and 39 read only `.data` and ignore `error` for Home, `useInsights` and `useComingUp`.
- **Impact:**
  - If a reload fails after the period or filter changed, `useCurrentData` and `useFreshData` treat the old period's rows as current. Activity then shows last period's rows and totals under the new period label, next to the error empty-state.
  - On Home, a failing Coming-up load (`repeatingService`) removes the card entirely. The user reads that as "nothing due". A failing main load leaves the skeleton forever.
- **Fix:** clear `data` when the key changes with an error, and render the error on Home and Coming up.
- **Verified by:** CONFIRMED (read). It needs a DB error, so it is unlikely.

### 10. Restoring a backup leaves Activity and Insights holding old filters. Low
- **Where:** BackupScreen.tsx:312-317 reloads settings and bumps the ledger. Delete all data instead resets the tab navigator (DeleteDataScreen.tsx:42).
- **Impact:** after a Replace, a category or account filter or an old period in Activity or Insights refers to ids that no longer exist. The result is "Nothing matches" with a chip labelled just "Account" or "Category".
- **Fix:** reset the tabs the same way after Replace.

### 11. Hide balances is not applied to snackbars. Low
- **Where:** transaction-actions.tsx:32 and :48, confirm-taken.ts:10-11, EntrySheet.tsx:280 and :316 all use raw `formatMoney`. The top-up variant at EntrySheet.tsx:305 uses `money()`, which is inconsistent.
- **Impact:** with balances hidden "for public use", "Deleted ₹…", "₹X still unrecorded" and "₹X · Food" are shown in clear.
- **Fix:** use `useMoney` or the `shown()` helper from repeating/actions.ts:70.

### ✅ DONE · 12. A too-large amount gets the wrong message. Low
- **Where:** EntrySheet.tsx:232-234 maps any null `parseMoney` to "Enter an amount more than zero." `cleanAmountInput` allows 13 digits (quick-entry.ts:123) but `MAX_AMOUNT` is ₹1,000,000,000,000 (money.ts:48).
- **Repro (t4):** 5000000000000 gives `parseMoney` null, so the user is told to enter an amount above zero. 1000000000001 is also null.
- **Fix:** say "That amount is too large" when the text is non-empty, parses as a number, and exceeds `MAX_AMOUNT`.

### ✅ DONE · 13. Stale after midnight and month rollover. Low
- **Where:** `today()` is computed inside each query. _layout.tsx:32-36 refreshes only on `AppState` "active". use-period-filters.ts:234 fixes the Activity and Insights range at mount.
- **Impact:** a screen left open in the foreground past midnight keeps yesterday's "today" (safe to spend, Coming up, Due today) until the next write or resume. Activity and Insights opened in a past month keep showing that period, labelled correctly, but not the new current one.
- **Fix:** a timer at local midnight that bumps the ledger.

### ✅ DONE · 14. Snackbar after Paid says "Next on <date>" even when that date is already late. Low
- **Where:** repeating/actions.ts:109. `next = firstOpen(...)` is the oldest still-open date.
- **Impact:** with several late weekly payments it can read "Next on 5 Nov" in the past.
- **Fix:** say "Still 2 late" or "Next due" when the date is before today.

### ✅ DONE · 15. "to pay in the next 30 days" includes overdue amounts. Low
- **Where:** ComingUpCard.tsx:64, with `toPay` summed at repeating.ts:128.
- **Fix:** label "₹X due or coming up".

### 16. Possible duplicate repeating payment on a fast double tap of Add. Low, suspected only
- **Where:** `useFormAction.run` (form.tsx:201-210) has no re-entrancy guard. The name check in repeating.service.ts:242-248 is check-then-insert, and the table has no unique (type, name) constraint.
- **Impact:** two concurrent saves could both pass the clash check. Account and category forms are protected by their unique-name constraints.
- **Fix:** guard `run` with a ref, and add a unique index on (type, lower(name)).

## Checked and found correct
- **Ledger store and writes:** every write calls `bumpLedger`, and the counter pattern avoids cross-store staleness. The app-resume bump works.
- **Double taps:** guarded in EntrySheet, PaySheet, ComingUpCard, QuickCards, Suggestions, Catch-up save, BalanceCheck record, UnrecordedScreen take, PaymentSheet Paid, and DeleteData.
- **Date handling:** local-day logic and half-open ranges. `cycleRange` and the month-start-day change handling in `usePeriodFilters` (keys include `startDay`). `splitByMonth` was fuzzed over 20,000 random cases for exact sums, parts inside the gap, and no zero or negative parts: 0 failures.
- **Totals agree** between Home "Spent this month", Home "Where it went" (month), Activity (month, no filters) and Insights (month) when no future-dated rows exist. Future dates cannot be entered, since Calendar `max = today`.
- **Transfers** are excluded from Spent and Received everywhere. Day totals and period totals use all rows, not just the first 40 drawn.
- **Entry sheet:**
  - The edit and link logic is correct (`off`, `pays`, `paysMatch`, `counts`).
  - Top-up, take-from-Unrecorded and Repeat saves undo their earlier parts on failure.
  - Account and category defaults follow the plan.
  - Archived accounts and categories only show when the edited row already uses them.
- **Payment statuses and text:**
  - "Due today", "Was due …", "Late", "N due", "Tomorrow" and "In N days" are consistent across Home, the repeating list and the pay sheet. Paused payments are hidden from Coming up and Catch up.
  - Skip, Paid and Undo restore the right state, and Undo applies to the latest snackbar only.
- **Unrecorded flow:** the balance-check correction is whole-rupee split, with the remainder in the last part. Unrecorded is excluded from quick cards, Add again and insights.
- **Catch-up save:** it writes `caughtUpTo` and clears the draft, and Undo restores both.
- **Hide balances** applies to Amount, `useMoney`, insight text (regex), chart labels and alert text, except finding 11.
- **Budgets and settings:** budget editor, month-start-day sheet and settings save paths surface errors. Per-category budgets apply only to month view without an account filter, which is stated in code.

## Could not check
- No device or emulator run: gestures, keyboard tracking in the Sheet, skeleton timing, accessibility and font scale.
- Domain internals (repeating, backup, insights, catch-up detection), service atomicity and the repositories were read only as far as the UI uses them. Other agents cover them.
- The Android share-sheet "saved or dismissed" behaviour in finding 7 is expo-sharing behaviour from memory, not run.
- `npm run check` was not run, to stay read-only.

Risk: findings 1 to 5 change figures the user relies on daily. Findings 9 and 16 depend on rare error or timing conditions.

---

# Review 2 (22 Dec 2026): new findings

Found in a second review after the two fix rounds: re-checking every finding above against the code, plus a fresh pass for issues the report didn't have. "Ran" means the real code was executed; "read" means traced in the code only. Nothing in the app was changed in this review.

### ✅ DONE · N1. Medium: Safe to spend drops to ₹0 on the day a set-aside bill is paid
- **Where:** `src/domain/summary.ts` `budgetStatus` (`safeToday`).
- **Repro (ran):** budget ₹30,000, ₹5,000 spent, ₹10,000 rent due today, 10 Dec. Before paying: ₹681.81 a day. After paying the rent today, with nothing else spent: ₹0. Next day: ₹714.28.
- **Why:** `floor((left + spentToday − billsDue) / daysLeft) − spentToday` adds the rent back to the pool, then takes all of it off again as "spent today".
- **Impact:** the main Home figure reads ₹0 on every bill day.
- **Fix:** subtract only today's non-bill spending (`pace` already separates `spentOnBills`; add today's bill part).

### ✅ DONE (archived items stay allowed; using one asks to unarchive it) · N2. Medium: Paid fails for a repeating payment whose account or category was archived, and the bill still counts as due
- **Where:** `src/application/repeating.service.ts` `pay` calls `checkReferences(..., null)`; `src/application/references.ts`.
- **Repro (ran):** a monthly ₹649 payment from "Old bank"; archive "Old bank" (allowed, no warning). Coming up and Safe to spend still count it; Paid throws "Old bank is archived." The same happens with an archived category, which the Pay sheet can't change.
- **Impact:** the one-tap Paid button fails every time, and the bill keeps lowering Safe to spend until it is skipped or the payment is edited.
- **Fix:** warn or refuse when archiving an account or category that an active repeating payment uses (`hasRepeating` exists), or let `pay` accept the payment's own references like an edit does.

### ✅ DONE · N3. Medium: A backup is refused whole if any transaction is dated after the restoring phone's today
- **Where:** `src/domain/backup.ts` (`pastDay` in the transaction schema).
- **Repro (ran):** a file with one transaction dated a day ahead gives "The backup is damaged: Dated in the future". Happens with a clock or timezone ahead at export, travel, or rows saved while the clock was wrong.
- **Impact:** the person's own backup can't be restored, and the message says "damaged".
- **Fix:** accept any valid date on restore (or allow a day or two of slack, or clamp and warn); keep the future-date rule for new entries.

### ✅ DONE · N4. Medium: An export isn't checked, so the app can write a backup it will later refuse
- **Where:** `src/application/backup.service.ts` `export`.
- **Repro (ran):** rows from before the latest fixes (a budget on an income category, a future-dated transaction) are exported without complaint; restoring that file fails with "a budget is on an income category" or "Dated in the future".
- **Impact:** false assurance; found only at restore time.
- **Fix:** run `parseBackup` on the export text before writing it, and repair such rows at startup.

### ✅ DONE · N5. Low: A backdated entry brings back the "catch up on 59 days" prompt for a new user
- **Where:** `src/domain/catch-up.ts` `missedDays` (`hasOlder`); `src/features/catch-up/missed.ts`.
- **Repro (ran):** day 2 of use, one entry yesterday plus one backdated more than 60 days: `{ first: 23 Oct, last: 20 Dec, count: 59, long: true }`.
- **Impact:** the A2 fix doesn't cover a backdated first entry.
- **Fix:** start the gap no earlier than the first day the app was used (oldest `createdAt`), not the oldest dated entry.

### N6. Low: "Budget at risk" misses routine large purchases
- **Where:** `src/domain/insights.ts` budget-risk (one-off threshold = a week of even budget).
- **Repro (ran):** a ₹7,000 weekly shop plus ₹50 a day on a ₹30,000 budget gives no warning, though the real pace is about ₹1,043 a day.
- **Fix:** leave out a big entry only when it happens once, not every week.

### N7. Low: Undo of a delete can restore an expense into a category that became income
- **Where:** `src/application/transaction.service.ts` `restore`; `category.service.ts` `inUse` ignores deleted rows.
- **Repro (ran):** delete an expense, change its category to income (allowed), tap Undo: an expense in an income category; the backup check then refuses the export.
- **Impact:** only inside the Undo window.
- **Fix:** have `restore` run `checkReferences`, or count deleted rows in `inUse`.

### N8. Low: A category can be merged away from Unrecorded
- **Where:** `src/application/category.service.ts` `merge` (no guard on the source).
- **Repro (ran):** `merge("unrecorded", food)` turns unplaced money into ordinary Food spending, and the "sort out" list empties.
- **Fix:** refuse Unrecorded as a merge source (related to C6, which is the other direction).

### ✅ DONE · N9. Low: A budget on an archived category can't be seen or removed
- **Where:** `src/features/budgets/screens/BudgetsScreen.tsx` (lists active expense categories only).
- **Repro (ran):** set a ₹2,000 budget, archive the category: the Budgets screen no longer shows it, but it still applies and can still show "Over budget".
- **Fix:** list budgets on archived categories too, or drop the budget when archiving (with a note).

### N10. Low: Deleting a bill's payment makes the date Late again, with no word at delete time
- **Where:** `src/features/activity/transaction-actions.tsx`; repeating `links()` counts live rows only.
- **Impact:** deleting what looks like a duplicate Rent entry makes that date Late, adds to Coming up and Safe to spend's bills, and after the Undo window there's no way back but re-entering it. The rule is documented; the delete message isn't.
- **Fix:** for a linked entry say "This was Rent's payment for 1 Nov; that date will be due again." (verified by reading)

### N11. Low: The balance check can't take an overdrawn bank account
- **Where:** `src/features/catch-up/components/BalanceCheck.tsx` (no negative amounts; the In credit / owed handling covers cards and loans only).
- **Impact:** a real −₹300 can't be entered; typing 0 says "₹300 more than Trace has". (verified by reading)

### ✅ DONE · N12. Low: Rounded "kept" percentages contradict the sentence
- **Where:** `src/features/insights/components/FlowChart.tsx`; `percent` in `src/domain/insights.ts`.
- **Repro (ran):** income ₹1,00,000, spent ₹99,800 → "You kept 0%"; spent ₹100 → "kept 100%"; spent ₹1,00,200 → "spent 0% more".
- **Fix:** show "under 1%" and don't round up to 100%.

### ✅ DONE · N13. Low: "Add what's missing" brings back things deleted since the backup
- **Where:** `planMerge` in `src/domain/backup.ts` (skips by id only).
- **Impact:** transactions deleted after the backup (past the one-day window), stopped repeating payments and removed accounts come back; a stopped payment returns with its old next date and shows as Late. The summary only says "Added N". (verified by reading)

### ✅ DONE · N14. Low: The "Where it went" card on Home shows a loading placeholder forever if its data fails to load
- **Where:** `src/features/home/components/WhereItWentCard.tsx` (draws the skeleton whenever there are no rows; never reads `error`).
- **Impact:** the C9 fix covered the rest of Home but not this card. (verified by reading)

### N15. Low: Leftovers of the comma fix (A3/A8)
- **Repro (ran):** `parseMoney("1,2,3")` is ₹123 and `"1,234,56"` is ₹1,23,456 (bad grouping accepted, not refused); `cleanAmountInput("1.234.567,50")` becomes "1.23" (visible in the field).
- **Fix:** accept commas only in real thousand / lakh groups; otherwise refuse.

### ✅ DONE · N16. Low: Leftover of the Replace warning (L2/C8)
- **Where:** `src/features/backup/screens/BackupScreen.tsx`.
- **Impact:** the Replace button is styled as dangerous, and "Export a backup first" is shown, only when the phone has transactions; a phone with accounts, budgets or repeating payments but no transactions gets the mild style. The confirm dialog's button is still marked destructive. (verified by reading)
