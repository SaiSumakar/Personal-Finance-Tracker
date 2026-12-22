// The backup file: what it contains, how it's checked before anything is written, and how a
// merge decides which records are new. Pure: no files, no database.

import { z } from "zod";

import { daysBetween, isLocalDay, toLocalDay, type LocalDay } from "./dates";
import { ACCOUNT_TYPES, type Account } from "./entities/account";
import { OVERALL_BUDGET_ID, type Budget } from "./entities/budget";
import { CATEGORY_KINDS, type Category } from "./entities/category";
import { REPEAT_UNITS, type RepeatingPayment } from "./entities/repeating";
import { noteKey, TRANSACTION_TYPES, type Transaction } from "./entities/transaction";
import { linkFor, linksFor, openDates, type Link } from "./repeating";
import { MAX_AMOUNT } from "./money";
import { accountName, categoryName, colorIndex } from "./schemas";

export const BACKUP_FORMAT = "trace-backup";
export const BACKUP_VERSION = 4;
/** 2: before repeating payments. 3: before transactions said which date they pay. Both read the same without them. */
const OLDER_VERSIONS = [2, 3];
/** Bigger files are refused before reading, and an export this big is refused too, so what can be exported can be restored. */
export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;

export type BackupData = {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  repeatingPayments: RepeatingPayment[];
  budgets: Budget[];
  settings: { key: string; value: string | null }[];
};

const id = z.string().min(1).max(100);
const date = z.string().pipe(z.coerce.date()).refine((d) => !Number.isNaN(d.getTime()), "Invalid date");
const minor = z.number().int().min(-MAX_AMOUNT).max(MAX_AMOUNT);
const positive = z.number().int().positive().max(MAX_AMOUNT);
const stamps = { createdAt: date, updatedAt: date };
// Files made before the unused `icon` field was dropped still carry it: accept it and leave it out.
const legacyIcon = { icon: z.string().nullable().optional() };
const withoutIcon = <T extends { icon?: unknown }>({ icon: _icon, ...rest }: T) => rest;

const localDay = z.string().refine(isLocalDay, "Invalid day");

const account = z
  .strictObject({
    id,
    name: accountName,
    type: z.enum(ACCOUNT_TYPES),
    openingBalance: minor,
    // Missing in files made before accounts remembered the day their balance was typed.
    balanceAsOf: localDay.nullable().default(null),
    colorIndex,
    ...legacyIcon,
    sortOrder: z.number().int(),
    archivedAt: date.nullable(),
    ...stamps,
  })
  .transform(withoutIcon);

const category = z
  .strictObject({
    id,
    name: categoryName,
    kind: z.enum(CATEGORY_KINDS),
    colorIndex,
    ...legacyIcon,
    sortOrder: z.number().int(),
    archivedAt: date.nullable(),
    ...stamps,
  })
  .transform(withoutIcon);

/** Accounts and category as the type needs them; the database CHECKs say the same. */
const rightShape = (t: { type: string; accountId: string; toAccountId: string | null; categoryId: string | null }) =>
  t.type === "transfer"
    ? t.toAccountId !== null && t.toAccountId !== t.accountId && t.categoryId === null
    : t.toAccountId === null && t.categoryId !== null;

const repeatingPayment = z
  .strictObject({
    id,
    type: z.enum(TRANSACTION_TYPES),
    name: z.string().trim().min(1).max(200),
    amount: positive,
    accountId: id,
    toAccountId: id.nullable(),
    categoryId: id.nullable(),
    unit: z.enum(REPEAT_UNITS),
    every: z.number().int().min(1).max(365),
    start: localDay,
    nextDue: localDay,
    pausedAt: date.nullable(),
    ...stamps,
  })
  .refine(rightShape, "A repeating payment has the wrong accounts or category for its type.");

const transaction = z
  .strictObject({
    id,
    type: z.enum(TRANSACTION_TYPES),
    amount: positive,
    accountId: id,
    toAccountId: id.nullable(),
    categoryId: id.nullable(),
    // Any real date: a file from a phone whose clock or time zone was ahead is still the person's data.
    // New entries can't be future-dated (schemas.ts); the preview says how many of these there are.
    date: localDay,
    note: z.string().max(200).nullable(),
    repeatingId: id.nullable().default(null),
    repeatingDue: localDay.nullable().default(null),
    ...stamps,
  })
  .refine(rightShape, "A transaction has the wrong accounts or category for its type.");

const budget = z.strictObject({ id, categoryId: id.nullable(), amount: positive });
const setting = z
  .strictObject({ key: z.string().min(1).max(100), value: z.string().max(1000).nullable() })
  .refine((s) => s.key !== "cycleStartDay" || (/^\d+$/.test(s.value ?? "") && Number(s.value) >= 1 && Number(s.value) <= 28), "The budget cycle must start on day 1 to 28");

const backupFileSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT, { error: "This isn't a Trace backup file." }),
  version: z.literal([...OLDER_VERSIONS, BACKUP_VERSION], { error: "This backup was made by a different version of Trace." }),
  exportedAt: date,
  data: z.strictObject({
    accounts: z.array(account),
    categories: z.array(category),
    transactions: z.array(transaction),
    repeatingPayments: z.array(repeatingPayment).default([]),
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
  if (data.accounts.length === 0) throw new Error("The backup is damaged: it has no accounts.");
  unique(data.accounts.map((a) => a.id), "accounts");
  unique(data.categories.map((c) => c.id), "categories");
  unique(data.transactions.map((t) => t.id), "transactions");
  unique(data.repeatingPayments.map((r) => r.id), "repeating payments");
  unique(data.settings.map((s) => s.key), "settings");
  unique(data.budgets.map((b) => b.id), "budgets");
  const pointsNowhere = (t: { accountId: string; toAccountId: string | null; categoryId: string | null }) =>
    !accounts.has(t.accountId) || (t.toAccountId && !accounts.has(t.toAccountId)) || (t.categoryId && !categories.has(t.categoryId));
  const repeating = new Set(data.repeatingPayments.map((r) => r.id));
  const kindOf = new Map(data.categories.map((c) => [c.id, c.kind]));
  const wrongKind = (t: { type: string; categoryId: string | null }) => t.categoryId !== null && t.type !== "transfer" && kindOf.get(t.categoryId) !== t.type;
  for (const t of data.transactions) {
    if (pointsNowhere(t)) throw new Error("The backup is damaged: a transaction points at a missing account or category.");
    if (t.repeatingId && !repeating.has(t.repeatingId)) throw new Error("The backup is damaged: a transaction points at a missing repeating payment.");
  }
  unique(data.transactions.flatMap((t) => (t.repeatingDue ? [`${t.repeatingId}:${t.repeatingDue}`] : [])), "payments for one date");
  if (data.transactions.some((t) => t.repeatingDue && !t.repeatingId)) throw new Error("The backup is damaged: a transaction pays a date of nothing.");
  if (data.repeatingPayments.some(pointsNowhere)) {
    throw new Error("The backup is damaged: a repeating payment points at a missing account or category.");
  }
  if (data.transactions.some(wrongKind) || data.repeatingPayments.some(wrongKind)) {
    throw new Error("The backup is damaged: an entry uses a category of the other kind.");
  }
  for (const b of data.budgets) {
    if (b.categoryId && !categories.has(b.categoryId)) throw new Error("The backup is damaged: a budget points at a missing category.");
    if (b.categoryId && kindOf.get(b.categoryId) !== "expense") throw new Error("The backup is damaged: a budget is on an income category.");
    if (b.id !== (b.categoryId ?? OVERALL_BUDGET_ID)) throw new Error("The backup is damaged: a budget has the wrong id.");
  }
  // Older files don't say which date an entry added by hand pays, so it is worked out here, once.
  if (result.data.version < BACKUP_VERSION) {
    const links = new Map(linksFor(data.repeatingPayments, [], data.transactions).map(({ id, ...link }) => [id, link]));
    data.transactions = data.transactions.map((t) => ({ ...t, ...links.get(t.id) }));
  }
  return result.data;
}

export function backupCounts(data: BackupData) {
  return {
    accounts: data.accounts.length,
    categories: data.categories.length,
    transactions: data.transactions.length,
    repeatingPayments: data.repeatingPayments.length,
    budgets: data.budgets.length,
  };
}

/** More than a fresh phone has: its one Cash account and default categories don't count. */
export function hasOwnData(c: ReturnType<typeof backupCounts>): boolean {
  return c.transactions + c.repeatingPayments + c.budgets > 0 || c.accounts > 1;
}

const nameKey = (name: string) => name.trim().toLowerCase();

/** "HDFC (backup)", "HDFC (backup 2)", within the name's limit. */
const backupName = (name: string, n: number, max: number) => {
  const suffix = n === 1 ? " (backup)" : ` (backup ${n})`;
  return `${name.trim().slice(0, max - suffix.length)}${suffix}`;
};

/**
 * Pairs each incoming record with one here (same id, or same `key`); the rest are new. One here is
 * never paired twice: when its id matches another record (names were swapped since), the one that
 * only shares its name is new, under a name of its own.
 */
function matchExisting<T extends { id: string; name: string }>(existing: T[], incoming: T[], key: (record: T) => string, maxName: number) {
  const ids = new Map<string, string>();
  const byKey = new Map(existing.map((r) => [key(r), r.id]));
  const existingIds = new Set(existing.map((r) => r.id));
  const incomingIds = new Set(incoming.map((r) => r.id));
  const taken = new Set([...existing, ...incoming].map(key));
  const added: T[] = [];
  for (const r of incoming) {
    const same = byKey.get(key(r));
    if (existingIds.has(r.id)) ids.set(r.id, r.id);
    else if (same && !incomingIds.has(same)) ids.set(r.id, same);
    else if (!same) added.push(r);
    else {
      let renamed = r;
      for (let n = 1; taken.has(key(renamed)); n++) renamed = { ...r, name: backupName(r.name, n, maxName) };
      taken.add(key(renamed));
      added.push(renamed);
    }
  }
  return { added, map: (id: string) => ids.get(id) ?? id };
}

export type MergePlan = Omit<BackupData, "settings"> & {
  /** Opening balances that accounts already here take over. */
  openingBalances: Pick<Account, "id" | "openingBalance">[];
  /** Names of accounts that started with another balance in the backup: this phone's is kept. */
  toCheck: string[];
};

/**
 * What a merge adds. Records already here (same id) are skipped. An account or category with
 * the same name as one here but another id (every install seeds its own "Cash" and "Food") is
 * treated as the same one, and the backup's other records are pointed at it. The same goes for
 * a repeating payment of the same type and name.
 * Existing data is never changed, except that an account matched by name with an opening balance
 * of zero (the starter Cash) takes the backup's. Settings are not merged.
 */
export function planMerge(existing: Omit<BackupData, "settings">, backup: BackupData): MergePlan {
  const { added: accounts, map: mapAccount } = matchExisting(existing.accounts, backup.accounts, (a) => nameKey(a.name), 40);
  const openingBalances: MergePlan["openingBalances"] = [];
  const toCheck: string[] = [];
  const accountsHere = new Map(existing.accounts.map((a) => [a.id, a]));
  for (const { id, openingBalance } of backup.accounts) {
    const here = accountsHere.get(mapAccount(id));
    // The same id is the same account: what this phone says about it stands.
    if (!here || here.id === id || here.openingBalance === openingBalance) continue;
    if (here.openingBalance === 0) openingBalances.push({ id: here.id, openingBalance });
    else toCheck.push(here.name);
  }
  const { added: categories, map: mapCategory } = matchExisting(existing.categories, backup.categories, (c) => `${c.kind}:${nameKey(c.name)}`, 30);
  const moved = <T extends { accountId: string; toAccountId: string | null; categoryId: string | null }>(t: T): T => ({
    ...t,
    accountId: mapAccount(t.accountId),
    toAccountId: t.toAccountId && mapAccount(t.toAccountId),
    categoryId: t.categoryId && mapCategory(t.categoryId),
  });
  const { added, map: mapRepeating } = matchExisting(existing.repeatingPayments, backup.repeatingPayments, (r) => `${r.type}:${noteKey(r.name)}`, 200);
  const repeatingPayments = added.map(moved);
  // Which date a transaction pays here. One already paid here, or that this phone's payment doesn't
  // have, is matched like an entry added by hand; without a match it stays as a plain transaction.
  const links = existing.transactions.filter((t) => t.repeatingId && t.repeatingDue) as Link[];
  const paymentsHere = new Map(existing.repeatingPayments.map((r) => [r.id, r]));
  const linkHere = (t: Transaction): Pick<Transaction, "repeatingId" | "repeatingDue"> => {
    if (!t.repeatingId) return { repeatingId: null, repeatingDue: null };
    const repeatingId = mapRepeating(t.repeatingId);
    const payment = paymentsHere.get(repeatingId);
    const kept = { repeatingId, repeatingDue: t.repeatingDue };
    if (!payment) return kept;
    const { repeatingDue: due } = t;
    if (due && repeatingId === t.repeatingId && !links.some((l) => l.repeatingId === repeatingId && l.repeatingDue === due)) return kept;
    if (due && openDates(payment, links, due).at(-1) === due) return kept;
    return linkFor([payment], links, { ...t, note: payment.name }) ?? { repeatingId: null, repeatingDue: null };
  };
  const existingTransactionIds = new Set(existing.transactions.map((t) => t.id));
  const transactions = backup.transactions
    .filter((t) => !existingTransactionIds.has(t.id))
    .map((t) => {
      const link = linkHere(t);
      if (link.repeatingDue) links.push(link as Link);
      return { ...moved(t), ...link };
    });

  // A budget's id is its category id (or "overall"); keep the one already set here.
  const existingBudgetIds = new Set(existing.budgets.map((b) => b.id));
  const budgets = backup.budgets
    .map((b) => (b.categoryId ? { ...b, id: mapCategory(b.categoryId), categoryId: mapCategory(b.categoryId) } : b))
    .filter((b) => !existingBudgetIds.has(b.id));

  return { accounts, categories, transactions, repeatingPayments, budgets, openingBalances, toCheck };
}

/** Days after the last backup before Home reminds. */
const BACKUP_REMINDER_DAYS = 30;
/** Never backed up: remind once there's a week of history to lose. */
const FIRST_BACKUP_AFTER_DAYS = 7;

export function shouldRemindBackup(lastBackupAt: Date | null, oldestTransaction: LocalDay | null, today: LocalDay): boolean {
  if (!oldestTransaction) return false;
  if (!lastBackupAt) return daysBetween(oldestTransaction, today) >= FIRST_BACKUP_AFTER_DAYS;
  return daysBetween(toLocalDay(lastBackupAt), today) >= BACKUP_REMINDER_DAYS;
}
