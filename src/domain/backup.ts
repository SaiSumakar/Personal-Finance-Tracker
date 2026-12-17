// The backup file: what it contains, how it's checked before anything is written, and how a
// merge decides which records are new. Pure: no files, no database.

import { z } from "zod";

import { daysBetween, isLocalDay, toLocalDay, type LocalDay } from "./dates";
import { ACCOUNT_TYPES, type Account } from "./entities/account";
import type { Budget } from "./entities/budget";
import { CATEGORY_COLOR_COUNT, CATEGORY_KINDS, type Category } from "./entities/category";
import { TRANSACTION_TYPES, type Transaction } from "./entities/transaction";
import { MAX_AMOUNT } from "./money";

export const BACKUP_FORMAT = "trace-backup";
export const BACKUP_VERSION = 2;
/** Refuse bigger files before reading them: no real ledger gets near this. */
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export type BackupData = {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  settings: { key: string; value: string | null }[];
};

const id = z.string().min(1).max(100);
const date = z.coerce.date().refine((d) => !Number.isNaN(d.getTime()), "Invalid date");
const minor = z.number().int().min(-MAX_AMOUNT).max(MAX_AMOUNT);
const positive = z.number().int().positive().max(MAX_AMOUNT);
const colorIndex = z.number().int().min(0).max(CATEGORY_COLOR_COUNT - 1);
const stamps = { createdAt: date, updatedAt: date };

const account = z.strictObject({
  id,
  name: z.string().trim().min(1).max(40),
  type: z.enum(ACCOUNT_TYPES),
  openingBalance: minor,
  colorIndex,
  icon: z.string().nullable(),
  sortOrder: z.number().int(),
  archivedAt: date.nullable(),
  ...stamps,
});

const category = z.strictObject({
  id,
  name: z.string().trim().min(1).max(30),
  kind: z.enum(CATEGORY_KINDS),
  colorIndex,
  icon: z.string().nullable(),
  sortOrder: z.number().int(),
  archivedAt: date.nullable(),
  ...stamps,
});

const transaction = z
  .strictObject({
    id,
    type: z.enum(TRANSACTION_TYPES),
    amount: positive,
    accountId: id,
    toAccountId: id.nullable(),
    categoryId: id.nullable(),
    date: z.string().refine(isLocalDay, "Invalid day"),
    note: z.string().max(200).nullable(),
    ...stamps,
  })
  .refine(
    (t) =>
      t.type === "transfer"
        ? t.toAccountId !== null && t.toAccountId !== t.accountId && t.categoryId === null
        : t.toAccountId === null && t.categoryId !== null,
    "A transaction has the wrong accounts or category for its type.",
  );

const budget = z.strictObject({ id, categoryId: id.nullable(), amount: positive });
const setting = z.strictObject({ key: z.string().min(1).max(100), value: z.string().max(1000).nullable() });

export const backupFileSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT, { error: "This isn't a Trace backup file." }),
  version: z.literal(BACKUP_VERSION, { error: "This backup was made by a different version of Trace." }),
  exportedAt: date,
  data: z.strictObject({
    accounts: z.array(account),
    categories: z.array(category),
    transactions: z.array(transaction),
    budgets: z.array(budget),
    settings: z.array(setting),
  }),
});
export type BackupFile = z.output<typeof backupFileSchema>;

/** Parses and checks a backup file. Throws an Error with a message for people. */
export function parseBackup(text: string): BackupFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("This file isn't a Trace backup (it isn't valid JSON).");
  }
  const result = backupFileSchema.safeParse(json);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue.path.length > 1 ? ` (${issue.path.slice(1, 3).join(" ")})` : "";
    throw new Error(issue.path[0] === "format" || issue.path[0] === "version" ? issue.message : `The backup is damaged: ${issue.message}${where}.`);
  }
  const { data } = result.data;

  // Every reference must point at something in the same file.
  const accounts = new Set(data.accounts.map((a) => a.id));
  const categories = new Set(data.categories.map((c) => c.id));
  const unique = (ids: string[], what: string) => {
    if (new Set(ids).size !== ids.length) throw new Error(`The backup is damaged: two ${what} share an id.`);
  };
  unique(data.accounts.map((a) => a.id), "accounts");
  unique(data.categories.map((c) => c.id), "categories");
  unique(data.transactions.map((t) => t.id), "transactions");
  for (const t of data.transactions) {
    if (!accounts.has(t.accountId) || (t.toAccountId && !accounts.has(t.toAccountId)) || (t.categoryId && !categories.has(t.categoryId))) {
      throw new Error("The backup is damaged: a transaction points at a missing account or category.");
    }
  }
  for (const b of data.budgets) {
    if (b.categoryId && !categories.has(b.categoryId)) throw new Error("The backup is damaged: a budget points at a missing category.");
  }
  return result.data;
}

export function backupCounts(data: BackupData) {
  return {
    accounts: data.accounts.length,
    categories: data.categories.length,
    transactions: data.transactions.length,
    budgets: data.budgets.length,
  };
}

const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * What a merge adds. Records already here (same id) are skipped. An account or category with
 * the same name as one here but another id (every install seeds its own "Cash" and "Food") is
 * treated as the same one, and the backup's transactions and budgets are pointed at it.
 * Existing data is never changed. Settings are not merged.
 */
export function planMerge(existing: Pick<BackupData, "accounts" | "categories" | "transactions" | "budgets">, backup: BackupData): Omit<BackupData, "settings"> {
  const accountIds = new Map<string, string>();
  const byAccountName = new Map(existing.accounts.map((a) => [nameKey(a.name), a.id]));
  const existingAccountIds = new Set(existing.accounts.map((a) => a.id));
  const accounts: Account[] = [];
  for (const a of backup.accounts) {
    const match = existingAccountIds.has(a.id) ? a.id : byAccountName.get(nameKey(a.name));
    if (match) accountIds.set(a.id, match);
    else accounts.push(a);
  }

  const categoryIds = new Map<string, string>();
  const byCategoryName = new Map(existing.categories.map((c) => [`${c.kind}:${nameKey(c.name)}`, c.id]));
  const existingCategoryIds = new Set(existing.categories.map((c) => c.id));
  const categories: Category[] = [];
  for (const c of backup.categories) {
    const match = existingCategoryIds.has(c.id) ? c.id : byCategoryName.get(`${c.kind}:${nameKey(c.name)}`);
    if (match) categoryIds.set(c.id, match);
    else categories.push(c);
  }

  const mapAccount = (id: string) => accountIds.get(id) ?? id;
  const mapCategory = (id: string) => categoryIds.get(id) ?? id;
  const existingTransactionIds = new Set(existing.transactions.map((t) => t.id));
  const transactions = backup.transactions
    .filter((t) => !existingTransactionIds.has(t.id))
    .map((t) => ({
      ...t,
      accountId: mapAccount(t.accountId),
      toAccountId: t.toAccountId && mapAccount(t.toAccountId),
      categoryId: t.categoryId && mapCategory(t.categoryId),
    }));

  // A budget's id is its category id (or "overall"); keep the one already set here.
  const existingBudgetIds = new Set(existing.budgets.map((b) => b.id));
  const budgets = backup.budgets
    .map((b) => (b.categoryId ? { ...b, id: mapCategory(b.categoryId), categoryId: mapCategory(b.categoryId) } : b))
    .filter((b) => !existingBudgetIds.has(b.id));

  return { accounts, categories, transactions, budgets };
}

/** Days after the last backup before Home reminds. */
export const BACKUP_REMINDER_DAYS = 30;
/** Never backed up: remind once there's a week of history to lose. */
export const FIRST_BACKUP_AFTER_DAYS = 7;

export function shouldRemindBackup(lastBackupAt: Date | null, oldestTransaction: LocalDay | null, today: LocalDay): boolean {
  if (!oldestTransaction) return false;
  if (!lastBackupAt) return daysBetween(oldestTransaction, today) >= FIRST_BACKUP_AFTER_DAYS;
  return daysBetween(toLocalDay(lastBackupAt), today) >= BACKUP_REMINDER_DAYS;
}
