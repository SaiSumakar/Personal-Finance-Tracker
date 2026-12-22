import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import type { BackupData, MergePlan } from "@/domain/backup";
import type { BackupRepository } from "@/domain/repositories/backup.repository";

import type { DataSource, Db } from "../data-source";
import { accounts, budgets, categories, notDeleted, repeatingPayments, settings, transactionColumns, transactions } from "../schema";
import { insertDefaults, SEEDED_KEY } from "../seed";

/** Rows per INSERT: stays far below SQLite's bound-parameter limit. */
const CHUNK = 100;

async function insertChunked<T>(rows: T[], write: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += CHUNK) await write(rows.slice(i, i + CHUNK));
}

async function insertAll(tx: Db, data: Omit<BackupData, "settings">) {
  // Parents before children, so every foreign key already has its row.
  await insertChunked(data.accounts, (rows) => tx.insert(accounts).values(rows));
  await insertChunked(data.categories, (rows) => tx.insert(categories).values(rows));
  await insertChunked(data.repeatingPayments, (rows) => tx.insert(repeatingPayments).values(rows));
  await insertChunked(data.transactions, (rows) => tx.insert(transactions).values(rows));
  await insertChunked(data.budgets, (rows) => tx.insert(budgets).values(rows));
}

async function deleteAll(tx: Db) {
  // Children before parents.
  await tx.delete(transactions);
  await tx.delete(repeatingPayments);
  await tx.delete(budgets);
  await tx.delete(categories);
  await tx.delete(accounts);
  await tx.delete(settings);
}

async function assertConsistent(tx: Db) {
  const broken = await tx.all(sql`PRAGMA foreign_key_check`);
  if (broken.length > 0) throw new Error("The backup has records that point at missing data.");
}

export class SQLiteBackupRepository implements BackupRepository {
  private readonly ds: DataSource;
  constructor(ds: DataSource) {
    this.ds = ds;
  }

  async readAll(): Promise<BackupData> {
    const db = this.ds.db;
    const [a, c, t, r, b, s] = await Promise.all([
      db.select().from(accounts),
      db.select().from(categories),
      // Deleted ones (waiting a day for Undo) aren't part of the data.
      db.select(transactionColumns).from(transactions).where(notDeleted()),
      db.select().from(repeatingPayments),
      db.select().from(budgets),
      db.select().from(settings),
    ]);
    return { accounts: a, categories: c, transactions: t, repeatingPayments: r, budgets: b, settings: s };
  }

  async replaceAll(data: BackupData): Promise<void> {
    await this.ds.exclusive(async (tx) => {
      await deleteAll(tx);
      await insertAll(tx, data);
      await insertChunked(data.settings, (rows) => tx.insert(settings).values(rows).onConflictDoNothing());
      // Restored data must never be topped up with first-launch defaults.
      await tx.insert(settings).values({ key: SEEDED_KEY, value: "1" }).onConflictDoUpdate({ target: settings.key, set: { value: "1" } });
      await assertConsistent(tx);
    });
  }

  async reset(): Promise<void> {
    await this.ds.exclusive(async (tx) => {
      await deleteAll(tx);
      await insertDefaults(tx, this.ds.newId);
    });
  }

  async merge(plan: MergePlan): Promise<void> {
    await this.ds.exclusive(async (tx) => {
      // The backup brings back a transaction deleted here: the deleted copy makes way for it.
      await insertChunked(plan.transactions, (rows) =>
        tx.delete(transactions).where(and(inArray(transactions.id, rows.map((t) => t.id)), isNotNull(transactions.deletedAt))),
      );
      await insertAll(tx, plan);
      for (const { id, openingBalance } of plan.openingBalances) {
        await tx.update(accounts).set({ openingBalance, updatedAt: new Date() }).where(eq(accounts.id, id));
      }
      await assertConsistent(tx);
    });
  }
}
