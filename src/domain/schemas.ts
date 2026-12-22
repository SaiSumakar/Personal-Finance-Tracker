import { z } from "zod";

import { isLocalDay, today } from "./dates";
import { ACCOUNT_TYPES } from "./entities/account";
import { CATEGORY_COLOR_COUNT, CATEGORY_KINDS } from "./entities/category";
import { REPEAT_UNITS } from "./entities/repeating";
import { THEMES } from "./entities/settings";
import { MAX_AMOUNT } from "./money";

// Trust boundary for everything a person or a backup file sends in. The database CHECKs repeat the
// money and shape rules, so a bug that skips these still cannot store a broken transaction.

const id = z.string().trim().min(1, "Missing id.");
const amount = z
  .number({ error: "Enter an amount." })
  .int("Amount must be in whole paise.")
  .positive("Amount must be more than zero.")
  .max(MAX_AMOUNT, "That amount is too large.");
const day = z.string().refine(isLocalDay, "Pick a valid date.");
// A transaction has happened: the add sheet already stops future dates, and so must every other way in.
const pastDay = day.refine((d) => d <= today(), "Pick today or an earlier date.");
const note = z
  .string()
  .trim()
  .max(200, "Keep the note under 200 characters.")
  .nullish()
  .transform((value) => value || null);
export const colorIndex = z.number().int().min(0).max(CATEGORY_COLOR_COUNT - 1);
export const accountName = z.string().trim().min(1, "Give the account a name.").max(40, "Keep the name under 40 characters.");
export const categoryName = z.string().trim().min(1, "Give the category a name.").max(30, "Keep the name under 30 characters.");

const movementFields = {
  type: z.enum(["expense", "income"]),
  amount,
  accountId: id,
  categoryId: z.string({ error: "Pick a category." }).trim().min(1, "Pick a category."),
};
const transferFields = {
  type: z.literal("transfer"),
  amount,
  accountId: id,
  toAccountId: z.string({ error: "Pick the account it goes to." }).trim().min(1, "Pick the account it goes to."),
};
const twoAccounts = (t: { accountId: string; toAccountId: string }) => t.accountId !== t.toAccountId;
const SAME_ACCOUNT = { path: ["toAccountId"], message: "Pick two different accounts." };

const moneyMovement = z.strictObject({ ...movementFields, date: pastDay, note });
const transfer = z.strictObject({ ...transferFields, date: pastDay, note }).refine(twoAccounts, SAME_ACCOUNT);

/** Create or edit a transaction. Unknown keys are rejected (a transfer can't carry a category). */
export const transactionInputSchema = z
  .discriminatedUnion("type", [moneyMovement, transfer])
  .transform((t) => ({
    type: t.type,
    amount: t.amount,
    accountId: t.accountId,
    toAccountId: t.type === "transfer" ? t.toAccountId : null,
    categoryId: t.type === "transfer" ? null : t.categoryId,
    date: t.date,
    note: t.note,
  }));
export type TransactionInput = z.output<typeof transactionInputSchema>;

const repeatFields = {
  name: z.string().trim().min(1, "Give it a name, like Rent.").max(200, "Keep the name under 200 characters."),
  unit: z.enum(REPEAT_UNITS),
  every: z.number({ error: "Enter a number." }).int("Enter a whole number.").min(1, "Enter 1 or more.").max(365, "Enter 365 or less."),
  start: day,
};

/** Create or edit a repeating payment. The same money rules as a transaction, plus how it repeats. */
export const repeatingInputSchema = z
  .discriminatedUnion("type", [
    z.strictObject({ ...movementFields, ...repeatFields }),
    z.strictObject({ ...transferFields, ...repeatFields }).refine(twoAccounts, SAME_ACCOUNT),
  ])
  .transform((r) => ({
    ...r,
    toAccountId: r.type === "transfer" ? r.toAccountId : null,
    categoryId: r.type === "transfer" ? null : r.categoryId,
  }));
export type RepeatingInput = z.output<typeof repeatingInputSchema>;

export const accountInputSchema = z.strictObject({
  name: accountName,
  type: z.enum(ACCOUNT_TYPES),
  openingBalance: z
    .number()
    .int("Balance must be in whole paise.")
    .min(-MAX_AMOUNT, "That balance is too large.")
    .max(MAX_AMOUNT, "That balance is too large.")
    .default(0),
  colorIndex: colorIndex.default(0),
});
export type AccountInput = z.output<typeof accountInputSchema>;

export const categoryInputSchema = z.strictObject({
  name: categoryName,
  kind: z.enum(CATEGORY_KINDS),
  colorIndex: colorIndex.default(0),
});
export type CategoryInput = z.output<typeof categoryInputSchema>;

export const budgetInputSchema = z.strictObject({
  categoryId: id.nullable(),
  amount,
});
export type BudgetInput = z.output<typeof budgetInputSchema>;

/** A partial settings change; each key is validated on its own. */
export const settingsUpdateSchema = z
  .strictObject({
    theme: z.enum(THEMES),
    cycleStartDay: z.number().int().min(1).max(28, "Pick a day from 1 to 28."),
    hideBalances: z.boolean(),
    showQuickCards: z.boolean(),
    budgetTipDismissed: z.boolean(),
    caughtUpTo: day.nullable(),
    catchUpSnoozedTo: day.nullable(),
    catchUpDraft: z.strictObject({
      items: z.array(z.strictObject({ date: day, amount, categoryId: id, accountId: id, note, repeatingId: id.optional() })),
      quiet: z.array(day),
    }),
    ignoredRepeats: z.array(z.string()),
    lastBackupAt: z.date().nullable(),
    backupFolder: z.string().max(2000).nullable(),
    updatePromptedVersion: z.string().max(50).nullable(),
  })
  .partial();
export type SettingsUpdate = z.output<typeof settingsUpdateSchema>;
