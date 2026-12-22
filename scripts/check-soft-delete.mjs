// Run: npm run check. Deleting a transaction keeps it a day for Undo, hidden everywhere, then removes it for good.
import assert from "node:assert/strict";

import { createTestDataSource } from "./sqlite-harness.mjs";

const { SQLiteAccountRepository } = await import("@/infrastructure/database/repositories/sqlite-account.repository");
const { SQLiteCategoryRepository } = await import("@/infrastructure/database/repositories/sqlite-category.repository");
const { SQLiteTransactionRepository } = await import("@/infrastructure/database/repositories/sqlite-transaction.repository");
const { SQLiteRepeatingRepository } = await import("@/infrastructure/database/repositories/sqlite-repeating.repository");
const { SQLiteBudgetRepository } = await import("@/infrastructure/database/repositories/sqlite-budget.repository");
const { SQLiteBackupRepository } = await import("@/infrastructure/database/repositories/sqlite-backup.repository");
const { seedOnce } = await import("@/infrastructure/database/seed");
const { AccountService } = await import("@/application/account.service");
const { CategoryService } = await import("@/application/category.service");
const { TransactionService } = await import("@/application/transaction.service");
const { NotFoundError } = await import("@/application/errors");
const { openDates } = await import("@/domain/repeating");
const { planMerge } = await import("@/domain/backup");

const ds = createTestDataSource();
await seedOnce(ds);
const accountsRepo = new SQLiteAccountRepository(ds);
const categoriesRepo = new SQLiteCategoryRepository(ds);
const repeating = new SQLiteRepeatingRepository(ds);
const backups = new SQLiteBackupRepository(ds);
const accounts = new AccountService(accountsRepo);
const categories = new CategoryService(categoriesRepo, new SQLiteBudgetRepository(ds));
const txs = new TransactionService({ transactions: new SQLiteTransactionRepository(ds), accounts: accountsRepo, categories: categoriesRepo, repeating });

const [cash] = await accounts.list();
const food = (await categories.list({ kind: "expense" })).find((c) => c.name === "Food");
const balance = async () => (await accounts.list()).find((a) => a.id === cash.id).balance;
const rows = () => ds.client.prepare("SELECT COUNT(*) AS n FROM transactions").get().n;
const entry = (amount, extra = {}) => ({ type: "expense", amount, accountId: cash.id, categoryId: food.id, date: "2026-12-10", ...extra });

// Deleted: gone from lists, balances, lookups and the oldest date, but still stored
const start = await balance();
await txs.create(entry(100_00, { date: "2026-12-12" }));
const old = await txs.create(entry(250_00, { note: "Lunch" }));
const created = old.createdAt;
await txs.delete(old.id);
assert.equal(await balance(), start - 100_00, "the balance leaves it out");
assert.deepEqual((await txs.list()).map((t) => t.amount), [100_00]);
await assert.rejects(txs.get(old.id), NotFoundError);
assert.equal(await txs.oldestDate(), "2026-12-12");
await assert.rejects(txs.delete(old.id), NotFoundError, "can't be deleted twice");
await assert.rejects(txs.update(old.id, entry(1)), NotFoundError, "or edited");
assert.equal(rows(), 2, "kept for Undo");

// Undo: the same row, createdAt kept (it used to be re-created with a new one)
const back = await txs.restore(old);
assert.deepEqual([back.id, back.createdAt.getTime(), await balance()], [old.id, created.getTime(), start - 350_00]);
assert.equal("deletedAt" in back, false, "the app never sees the column");
await assert.rejects(txs.restore(old), NotFoundError, "nothing to restore twice");

// A paid date opens again when its payment is deleted; paid again meanwhile, Undo brings the entry back unlinked
ds.client.exec(`INSERT INTO repeating_payments (id, type, name, amount, account_id, category_id, unit, every, start, next_due)
  VALUES ('rent', 'expense', 'Rent', 50000, '${cash.id}', '${food.id}', 'month', 1, '2026-12-01', '2026-12-01')`);
const link = { repeatingId: "rent", repeatingDue: "2026-12-01" };
const paid = await txs.create(entry(500_00, { date: "2026-12-01", note: "Rent" }), link);
const open = async () => openDates((await repeating.list())[0], await repeating.links(), "2026-12-01");
assert.deepEqual(await open(), []);
await txs.delete(paid.id);
assert.deepEqual(await open(), ["2026-12-01"], "deleted: due again");
const again = await txs.create(entry(500_00, { date: "2026-12-01", note: "Rent" }), link);
const restored = await txs.restore(paid);
assert.deepEqual([restored.repeatingId, again.repeatingId], [null, "rent"], "one date, one payment");
await txs.delete(again.id);
await txs.delete(restored.id);

// Backup: deleted ones aren't exported; merging a backup that has one brings it back
const exported = (await backups.readAll()).transactions;
assert.equal(exported.some((t) => t.id === again.id), false);
assert.equal(exported.some((t) => "deletedAt" in t), false, "same backup format as before");
const plan = planMerge(await backups.readAll(), { ...(await backups.readAll()), transactions: [...exported, { ...again, ...{ repeatingId: null, repeatingDue: null } }] });
await backups.merge(plan);
assert.equal((await txs.get(again.id)).amount, 500_00);
await txs.delete(again.id);

// Purge: more than a day after deleting, it is gone for good; newer ones stay restorable
const before = rows();
assert.equal(await txs.purgeDeleted(), 0, "deleted just now");
ds.client.prepare("UPDATE transactions SET deleted_at = unixepoch() - 25 * 3600 WHERE id = ?").run(restored.id);
assert.equal(await txs.purgeDeleted(), 1);
assert.equal(rows(), before - 1);
assert.ok(await txs.restore(again), "a newer one can still be undone");

// A category or account used only by deleted entries can be deleted; those entries go with it
const snacks = await categories.create({ name: "Snacks", kind: "expense", colorIndex: 1 });
const wallet = await accounts.create({ name: "Wallet", type: "cash", openingBalance: 0 });
const gone = await txs.create(entry(10_00, { categoryId: snacks.id, accountId: wallet.id }));
await txs.delete(gone.id);
assert.equal(await categories.canDelete(snacks.id), true);
await categories.delete(snacks.id);
await accounts.delete(wallet.id);
assert.equal(ds.client.prepare("SELECT COUNT(*) AS n FROM transactions WHERE id = ?").get(gone.id).n, 0);
assert.deepEqual(ds.client.prepare("PRAGMA foreign_key_check").all(), []);

// First use is when the earliest live entry was entered, not its date: a backdated entry doesn't move it (N5)
{
  const { toLocalDay } = await import("@/domain/dates");
  const fresh = createTestDataSource();
  await seedOnce(fresh);
  const t = new TransactionService({ transactions: new SQLiteTransactionRepository(fresh), accounts: new SQLiteAccountRepository(fresh), categories: new SQLiteCategoryRepository(fresh), repeating: new SQLiteRepeatingRepository(fresh) });
  assert.equal(await t.firstUsedDay(), null);
  const [acc] = await new SQLiteAccountRepository(fresh).list();
  const [cat] = await new SQLiteCategoryRepository(fresh).list({ kind: "expense" });
  await t.create(entry(100, { date: "2026-03-01", accountId: acc.id, categoryId: cat.id }));
  assert.deepEqual([await t.oldestDate(), await t.firstUsedDay()], ["2026-03-01", toLocalDay(new Date())]);
}

console.log("check-soft-delete: ok");
