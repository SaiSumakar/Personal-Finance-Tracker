# Repeating payments: build plan

Screens: `docs/design/repeating-payments.html`. Status: steps 1 to 4 built; step 5 to do.

**Goal:** people say what repeats, Trace suggests what it notices, and one tap records each payment when it is due. Nothing is added to the ledger without a tap.

## Rules

1. **What repeats:** an expense, income or transfer, every N days, weeks, months or years.
2. **It needs a name.** The name is saved as the transaction's note. With Repeat on and no note, the add sheet asks for one.
3. **Dates stay put.** Each date is counted from the first one, not from the last payment. The 31st becomes 30 Apr, then 31 May again. 29 Feb becomes 28 Feb in other years.
4. **Due payments stay on Home until Paid or Skip**, however late. If several dates of one payment are late, the oldest shows first with "and 2 more". Each tap settles one date.
5. **Paid** saves the transaction for today and moves to the next date, together or not at all. **Undo** reverses both. **Skip** only moves the date, also with Undo.
6. **Logging it yourself counts as paid** when type and name match, the amount is within 25%, and the date is close: from a few days early (a third of the gap, at most 7 days) until the next date's window opens. If the amount is further off, it stays due, so a small "Rent" entry can't hide the real rent.
   - This is worked out when the list loads, never stored. Deleting your entry makes the payment due again.
7. **Pause** hides it. Resuming starts at the next date from today, with no backlog.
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
| `next_due` | The oldest date not yet paid or skipped |
| `paused_at`, `created_at`, `updated_at` | |

New nullable column `transactions.repeating_id`, set by Paid and by the add sheet. It keeps a late payment from being mistaken for the next one (rule 6 looks only at entries without it), and it fills "Already paid".

Refused suggestions go in a setting, `ignoredRepeats`. It is left out of backups, because a backup setting is limited to 1,000 characters; after a restore Trace may suggest them again. Deleting a repeating expense adds its name too, or Trace would suggest it straight back.

## Traps in the current code

- **Foreign keys are off inside `exclusive` transactions**, so cascades don't run there. Merging a category must move its repeating payments by hand, and deleting a repeating payment must clear `repeating_id` by hand.
- **Deleting an account or category** only checks for transactions. It must also check repeating payments, and say so. The same goes for changing a category's kind.
- **Archived account or category:** Paid must fail with "HDFC Savings is archived", and the payment stays editable. `checkReferences` in `TransactionService` is private, so it moves to a shared function.
- **Backups reject unknown fields.** The version goes from 2 to 3, and version 2 files must still restore. An older Trace then says "made by a different version" instead of "damaged".
- **Merging a backup** must point repeating payments at the matched accounts and categories, skip ones already here (same id, or same type and name). A payment whose repeating payment was matched by name loses its link, so it counts as logged by hand and settles its date here.
- **Delete all data and Replace** must clear the new table: transactions first, then repeating payments, then categories and accounts.
- **Undo of a deleted transaction** must keep its `repeating_id`.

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

### 5. Catch up, docs, phone check
- Catch up lists repeating expenses that fell due in the gap, plus detected ones not tracked yet. It keeps saving plain transactions with the same name and date, so rule 6 marks them paid.
- Update `DESIGN.md`, `PRODUCT.md` and the "Recurring transactions" line in `docs/REBUILD_PLAN.md`.
- On the phone: dark, light, 1.3× text, screen reader labels, and an update over existing data. **Export a backup before installing**: this step changes the real database.

## Not in this build

Phone reminders, adding payments automatically, taking bills out of Safe to spend, end dates, "last working day", turning an old transaction into a repeating one, splitting the monthly total by category.

## Known limits

- Two repeating payments of one type can't share a name (two "Recharge"): they would settle each other's dates. Trace asks for another name.
- Deleting a payment recorded with **Paid** later, from Activity, doesn't make it due again.
- After a long break, a weekly payment takes one tap per missed week, unless it is caught up in Catch up.
