# Repeating payments: build plan

Screens: `docs/design/repeating-payments.html`. Status: all steps built. Step 6 replaced how a date counts as paid; steps 1 to 5 describe the first version.

**Goal:** people say what repeats, Trace suggests what it notices, and one tap records each payment when it is due. Nothing is added to the ledger without a tap.

## Rules

1. **What repeats:** an expense, income or transfer, every N days, weeks, months or years.
2. **It needs a name.** The name is saved as the transaction's note. With Repeat on and no note, the add sheet asks for one.
3. **Dates stay put.** Each date is counted from the first one, not from the last payment. The 31st becomes 30 Apr, then 31 May again. 29 Feb becomes 28 Feb in other years.
4. **Due payments stay on Home until Paid or Skip**, however late. If several dates of one payment are late, the oldest shows first with "and 2 more". Each tap settles one date.
5. **A date is paid when a transaction is linked to it.** The link (which payment, which date) is stored with the transaction, so editing its name, amount or day, or editing the repeating payment, never changes what is paid. Deleting the transaction makes the date due again. The database allows one transaction per date.
   - **Paid** saves a linked transaction for today; a late one asks whether it was paid on its due date or today. **Undo** removes it. **Skip** moves past the date, also with Undo.
   - Paid first looks for an unlinked entry with the same name, whatever its amount, and asks "Is this it?" so nothing is recorded twice. It asks the same when a balance check already saved enough unrecorded money in that account.
6. **Logging it yourself** is linked when it is saved. It pays its own day if that is open, otherwise the oldest open date, up to a few days ahead (a third of the gap, at most 7 days).
   - On the add and edit sheets the link is shown above Save ("Counts as Rent, due 21 Dec"), whatever the amount, and can be turned off. With another amount it offers "Use ₹18,000 from now on".
   - Where nothing is shown (quick cards, "Add again today", Catch up), it is linked only when the amount is within 25%. Otherwise the date stays due and Paid asks.
7. **Pause** hides it, with Undo. Resuming starts at the next open date from today, with no backlog.
8. **Delete** removes the repeating payment and keeps its past transactions.
9. **Suggestions** use today's detection, minus what is already tracked or refused.
   - **After the update:** nobody has repeating payments yet, so Coming up would go empty. The first suggestion card therefore lists everything detected, with "Track all" and "Choose". After that, one at a time.

## Data

New table `repeating_payments`:

| Column | Meaning |
|---|---|
| `id`, `type`, `amount`, `account_id`, `to_account_id`, `category_id` | As in `transactions`, with the same CHECK rules |
| `name` | Required, up to 200 characters; becomes the note |
| `unit`, `every` | `day` / `week` / `month` / `year`, and 1 to 365 |
| `start` | First date; every later one is counted from it |
| `next_due` | Dates before this are finished. It moves on Skip, on Resume and when the dates are changed, not on Paid |
| `paused_at`, `created_at`, `updated_at` | |

Nullable columns `transactions.repeating_id` and `repeating_due`: the payment and the date it pays, unique together. Rows recorded before `repeating_due` existed have only the first; their dates are before `next_due`. `linkPastOnce` linked the entries logged by hand, once, at the first start after the update.

Refused suggestions go in a setting, `ignoredRepeats`. It is left out of backups, because a backup setting is limited to 1,000 characters; after a restore Trace may suggest them again. Deleting a repeating expense adds its name too, or Trace would suggest it straight back.

## Traps in the current code

- **Foreign keys are off inside `exclusive` transactions**, so cascades don't run there. Merging a category must move its repeating payments by hand, and deleting a repeating payment must clear the links by hand.
- **Deleting an account or category** only checks for transactions. It must also check repeating payments, and say so. The same goes for changing a category's kind.
- **Archived account or category:** Paid must fail with "HDFC Savings is archived", and the payment stays editable. `checkReferences` in `TransactionService` is private, so it moves to a shared function.
- **Backups reject unknown fields.** The version is 4. Version 2 and 3 files still restore; entries logged by hand are linked while reading them.
- **Merging a backup** must point repeating payments at the matched accounts and categories, and skip ones already here (same id, or same type and name). A link comes along unless its date is already paid here; then the transaction is matched like one logged by hand, or stays unlinked.
- **Delete all data and Replace** must clear the new table: transactions first, then repeating payments, then categories and accounts.
- **Undo of a deleted transaction** must keep its link, unless the repeating payment is gone or the date was paid meanwhile.

## Steps

Each step is one commit, leaves the app working, and ends with typecheck, lint and `npm run check`.

### 1. Rules, no screens (done)
- `src/domain/entities/repeating.ts`; input schema in `src/domain/schemas.ts`.
- `src/domain/repeating.ts` (pure): the date series, next date, matching (rule 6), what is due and upcoming, monthly total, words ("Every 28 days").
- `src/domain/insights.ts`: detection returns suggestions, leaving out tracked and refused names.
- New `scripts/check-repeating.mjs`.

**Done when** the checks cover: 31 Jan through a leap and a normal February, 29 Feb yearly, every 28 days across a year end, several late dates, a payment entered early, late and with a very different amount, a late Paid not settling the next date, and pause and resume.

### 2. Storage and backup (done)
- Schema, `npm run db:generate`, repository, `RepeatingService` (create, update, pay, skip, pause, delete, undo), wiring in `src/di/container.ts`.
- All the traps above: account and category services and repositories, `src/domain/backup.ts`, the backup repository, the counts on the Backup and Delete all data screens.
- Extend `check-repositories`, `check-services`, `check-backup` and `check-schemas`.

**Done when** the checks cover: Paid is all or nothing, Undo restores both parts, a version 2 file still restores, export then replace gives identical data, merging twice adds nothing, and a category merge moves its repeating payments.

### 3. Adding and managing (done)
- Add sheet: the **Repeat** row (new entries only) and the Repeat sheet. The transaction and the repeating payment are saved together, with one Undo.
- `src/app/repeating/index.tsx` (list and total) and `[id].tsx` (add and edit form), linked from Settings → Money.
- The one-payment sheet: details, past payments, Edit, Pause, Delete.
- `Calendar` already allows future days when `max` is left out, so it needs no change.

**Done when** you can add rent from the add sheet, see it in the list, edit, pause and delete it.

### 4. Home (done)
- `ComingUpCard`: Paid and Skip on due payments, the 30-day total (expenses only), All.
- The pay sheet, with "Use ₹15,500 from now on" when the amount changed.
- The suggestion card, including the first-time version. Remove `upcomingPayments`, which nothing uses after this.

**Done when** every tap on the card has a working Undo, amounts hide with balances, and the first open after the update offers what Coming up used to show.

### 5. Catch up, docs, phone check (done)
- Catch up lists repeating expenses that fell due in the gap, plus detected ones not tracked yet. It keeps saving plain transactions with the same name and date, so rule 6 marks them paid.
- Update `DESIGN.md`, `PRODUCT.md` and the "Recurring transactions" line in `docs/REBUILD_PLAN.md`.
- On the phone: dark, light, 1.3× text, screen reader labels, and an update over existing data. **Export a backup before installing**: this step changes the real database.

### 6. Stored links (done)
- Before this, entries logged by hand were matched again on every load, so an edited name or amount made a paid date due again. Now rules 5 and 6 decide once, when saving.

**Done when** the checks cover: every way of paying, edits on both sides, deletes with Undo, merges, older backups, and the one-time linking (`check-link-past.mjs`).

## Not in this build

Phone reminders, adding payments automatically, end dates, "last working day", turning an old transaction into a repeating one, splitting the monthly total by category.

## Known limits

- Two repeating payments of one type can't share a name (two "Recharge"): an entry couldn't tell which one it pays. Trace asks for another name.
- Skipping a date finishes the ones before it: deleting an older payment later doesn't make that one due again.
- After a long break, a weekly payment takes one tap per missed week, unless it is caught up in Catch up.
