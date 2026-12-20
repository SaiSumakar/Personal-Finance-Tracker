// Run: npm run check. Backups over real SQLite: round trip, merge, and refusing bad files.
import assert from "node:assert/strict";

import { createTestDataSource } from "./sqlite-harness.mjs";

const { SQLiteAccountRepository } = await import("@/infrastructure/database/repositories/sqlite-account.repository");
const { SQLiteCategoryRepository } = await import("@/infrastructure/database/repositories/sqlite-category.repository");
const { SQLiteTransactionRepository } = await import("@/infrastructure/database/repositories/sqlite-transaction.repository");
const { SQLiteBudgetRepository } = await import("@/infrastructure/database/repositories/sqlite-budget.repository");
const { SQLiteBackupRepository } = await import("@/infrastructure/database/repositories/sqlite-backup.repository");
const { seedOnce } = await import("@/infrastructure/database/seed");
const { TransactionService } = await import("@/application/transaction.service");
const { BackupService } = await import("@/application/backup.service");
const { ValidationError, RepositoryError } = await import("@/application/errors");
const { parseBackup, shouldRemindBackup } = await import("@/domain/backup");

/** A seeded phone with services. */
async function phone() {
  const ds = createTestDataSource();
  await seedOnce(ds);
  const accounts = new SQLiteAccountRepository(ds);
  const categories = new SQLiteCategoryRepository(ds);
  const txs = new TransactionService({ transactions: new SQLiteTransactionRepository(ds), accounts, categories });
  const repo = new SQLiteBackupRepository(ds);
  const [cash] = await accounts.list();
  const food = (await categories.list({ kind: "expense" })).find((c) => c.name === "Food");
  return { ds, accounts, categories, txs, repo, backups: new BackupService(repo), cash, food };
}
const ledger = async (repo) => {
  const { settings, ...data } = await repo.readAll();
  const byId = (rows) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));
  return Object.fromEntries(Object.entries(data).map(([k, rows]) => [k, byId(rows)]));
};

// --- A phone with some history
const a = await phone();
const bank = await a.accounts.create({ name: "HDFC", type: "bank", openingBalance: 5_000_00, colorIndex: 1 });
await a.txs.create({ type: "expense", amount: 420_50, accountId: a.cash.id, categoryId: a.food.id, date: "2026-12-17", note: "Swiggy" });
await a.txs.create({ type: "transfer", amount: 1_000_00, accountId: bank.id, toAccountId: a.cash.id, date: "2026-12-16" });
await new SQLiteBudgetRepository(a.ds).upsert({ categoryId: null, amount: 30_000_00 });
const { text, counts } = await a.backups.export(new Date("2026-12-17T10:00:00Z"));
assert.deepEqual(counts, { accounts: 2, categories: 19, transactions: 2, budgets: 1 });

// --- Replace on another phone gives exactly the same ledger
const b = await phone();
await b.txs.create({ type: "expense", amount: 1, accountId: b.cash.id, categoryId: b.food.id, date: "2026-12-01" });
const preview = await b.backups.preview(text);
assert.equal(preview.hereHasTransactions, true);
assert.equal(preview.counts.transactions, 2);
await b.backups.replace(preview.file);
assert.deepEqual(await ledger(b.repo), await ledger(a.repo), "replace = identical data");
await seedOnce(b.ds);
assert.equal((await b.accounts.list()).length, 2, "restored data isn't topped up with defaults");

// --- Restore keeps this phone's own backup date, not the other phone's
const d = await phone();
const { SQLiteSettingsRepository } = await import("@/infrastructure/database/repositories/sqlite-settings.repository");
await new SQLiteSettingsRepository(a.ds).set({ lastBackupAt: "2026-01-01T00:00:00.000Z", hideBalances: "1" });
await new SQLiteSettingsRepository(d.ds).set({ lastBackupAt: "2026-12-01T00:00:00.000Z" });
await d.backups.replace(parseBackup((await a.backups.export()).text));
const dSettings = await new SQLiteSettingsRepository(d.ds).getAll();
assert.equal(dSettings.lastBackupAt, "2026-12-01T00:00:00.000Z", "backup date stays as this phone had it");
assert.equal(dSettings.hideBalances, "1", "data preferences come from the backup");

// --- Unrecorded money keeps working after a restore and a merge; an unfinished catch-up list stays behind
{
  const { UNRECORDED_ID } = await import("@/domain/catch-up");
  const { SettingsService } = await import("@/application/settings.service");
  const from = await phone();
  const settingsOf = (p) => new SettingsService(new SQLiteSettingsRepository(p.ds));
  await from.txs.recordUnrecorded([{ accountId: from.cash.id, amount: 900_00 }], "2026-11-29", "2026-12-03", 1);
  await from.categories.update(UNRECORDED_ID, { name: "Lost money", kind: "expense", colorIndex: 2 });
  const item = { date: "2026-12-18", amount: 100, categoryId: from.food.id, accountId: from.cash.id, note: "x".repeat(150) };
  await settingsOf(from).update({ caughtUpTo: "2026-12-03", catchUpDraft: { items: Array(10).fill(item), quiet: ["2026-12-17"] } });
  assert.equal((await settingsOf(from).get()).catchUpDraft.items.length, 10, "the list survives closing the app");
  const copy = parseBackup((await from.backups.export()).text);

  const restored = await phone();
  await restored.backups.replace(copy);
  const there = await settingsOf(restored).get();
  assert.equal(there.caughtUpTo, "2026-12-03");
  assert.deepEqual(there.catchUpDraft, { items: [], quiet: [] });

  const joined = await phone();
  await joined.txs.recordUnrecorded([{ accountId: joined.cash.id, amount: 50_00 }], "2026-12-01", "2026-12-01", 1);
  await joined.backups.merge(copy);
  for (const [p, count] of [[restored, 2], [joined, 3]]) {
    const all = await p.txs.unrecorded();
    assert.equal(all.length, count);
    const account = all[0].accountId;
    const taken = await p.txs.takeFromUnrecorded(all[0].id, { type: "expense", amount: 10_00, accountId: account, categoryId: (await p.categories.list({ kind: "expense" }))[0].id, date: "2026-12-01" });
    assert.equal(taken.left, all[0].amount - 10_00);
  }
  // A damaged list is dropped, not fatal
  await new SQLiteSettingsRepository(from.ds).set({ catchUpDraft: "{broken" });
  assert.deepEqual((await settingsOf(from).get()).catchUpDraft, { items: [], quiet: [] });
}

// --- Merge maps the other phone's seeded Cash/Food by name, and is idempotent
const c = await phone();
await c.txs.create({ type: "expense", amount: 99_00, accountId: c.cash.id, categoryId: c.food.id, date: "2026-12-10" });
const added = await c.backups.merge(parseBackup(text));
assert.deepEqual(added, { accounts: 1, categories: 0, transactions: 2, budgets: 1 }, "only HDFC is new; Cash and categories match by name");
const merged = await ledger(c.repo);
assert.equal(merged.accounts.filter((x) => x.name === "Cash").length, 1);
assert.equal(merged.transactions.length, 3);
assert.ok(merged.transactions.every((t) => merged.accounts.some((x) => x.id === t.accountId)), "every transaction points at a real account");
const swiggy = merged.transactions.find((t) => t.note === "Swiggy");
assert.equal(swiggy.accountId, c.cash.id, "moved onto this phone's Cash");
assert.equal(swiggy.categoryId, c.food.id, "and this phone's Food");
assert.deepEqual(await c.backups.merge(parseBackup(text)), { accounts: 0, categories: 0, transactions: 0, budgets: 0 });
assert.deepEqual(await ledger(c.repo), merged, "merging twice changes nothing");

// --- Bad files are refused before anything is written
const file = JSON.parse(text);
const variant = (change) => {
  const copy = structuredClone(file);
  change(copy);
  return JSON.stringify(copy);
};
const refused = (input, pattern) => assert.throws(() => parseBackup(input), pattern);
refused("not json", /isn't valid JSON/);
refused(variant((f) => (f.format = "other")), /isn't a Trace backup/);
refused(variant((f) => (f.version = 1)), /different version/);
refused(variant((f) => (f.data.transactions[0].amount = 12.5)), /damaged/);
refused(variant((f) => (f.data.transactions[0].amount = -100)), /damaged/);
refused(variant((f) => (f.data.transactions[0].date = "2026-12-17T10:00:00Z")), /damaged/);
refused(variant((f) => (f.data.transactions.find((t) => t.type === "transfer").categoryId = a.food.id)), /damaged/);
refused(variant((f) => (f.data.transactions[0].accountId = "nowhere")), /missing account or category/);
refused(variant((f) => (f.data.budgets[0].categoryId = "nowhere")), /missing category/);
refused(variant((f) => f.data.accounts.push({ ...f.data.accounts[0] })), /share an id/);
refused(variant((f) => (f.data.accounts[0].extra = "x")), /damaged/);
await assert.rejects(b.backups.preview("{}"), ValidationError);

// --- Files made before `icon` was dropped still restore, without it
const legacy = parseBackup(variant((f) => [...f.data.accounts, ...f.data.categories].forEach((r) => (r.icon = null))));
assert.equal("icon" in legacy.data.accounts[0] || "icon" in legacy.data.categories[0], false, "icon left out");
await b.backups.replace(legacy);

// --- A file that passes the checks but breaks a database rule changes nothing
const before = await ledger(b.repo);
const clash = parseBackup(variant((f) => f.data.accounts.push({ ...f.data.accounts[0], id: "other-id", name: "hdfc" })));
await assert.rejects(b.backups.replace(clash), RepositoryError);
assert.deepEqual(await ledger(b.repo), before, "failed replace rolled back");

// --- Delete everything: exactly a first launch again, settings included, and usable straight away
{
  const { SettingsService } = await import("@/application/settings.service");
  const { DEFAULT_SETTINGS } = await import("@/domain/entities/settings");
  const shape = async (p) => {
    const d = await p.repo.readAll();
    const plain = (rows) => rows.map(({ id: _id, createdAt: _c, updatedAt: _u, ...rest }) => JSON.stringify(rest)).sort();
    return { ...Object.fromEntries(["accounts", "categories", "transactions", "budgets"].map((k) => [k, plain(d[k])])), settings: d.settings };
  };
  const used = await phone();
  const settings = new SettingsService(new SQLiteSettingsRepository(used.ds));
  await used.backups.replace(parseBackup(text));
  const [cashThere] = await used.accounts.list();
  await used.txs.recordUnrecorded([{ accountId: cashThere.id, amount: 100 }], "2026-12-01", "2026-12-01", 1);
  await settings.update({ theme: "dark", hideBalances: true, showQuickCards: false, cycleStartDay: 25, caughtUpTo: "2026-12-01", lastBackupAt: new Date() });
  assert.notDeepEqual(await shape(used), await shape(await phone()));

  // A failure half way leaves everything as it was
  const whole = await used.repo.readAll();
  const { newId } = used.ds;
  used.ds.newId = () => { throw new Error("out of ids"); };
  await assert.rejects(used.backups.reset(), RepositoryError);
  used.ds.newId = newId;
  assert.deepEqual(await used.repo.readAll(), whole, "failed reset rolled back");

  await used.backups.reset();
  assert.deepEqual(await shape(used), await shape(await phone()), "same as a new phone");
  assert.deepEqual(await settings.get(), DEFAULT_SETTINGS);
  await seedOnce(used.ds);
  assert.equal((await used.accounts.list()).length, 1, "the next launch adds nothing twice");
  const [cashNow] = await used.accounts.list();
  const foodNow = (await used.categories.list({ kind: "expense" })).find((c) => c.name === "Food");
  await used.txs.create({ type: "expense", amount: 100, accountId: cashNow.id, categoryId: foodNow.id, date: "2026-12-17" });
}

// --- Backup reminder
assert.equal(shouldRemindBackup(null, null, "2026-12-17"), false, "nothing to lose yet");
assert.equal(shouldRemindBackup(null, "2026-12-12", "2026-12-17"), false, "under a week of history");
assert.equal(shouldRemindBackup(null, "2026-12-10", "2026-12-17"), true);
assert.equal(shouldRemindBackup(new Date(2026, 10, 20), "2026-01-01", "2026-12-17"), false, "27 days ago");
assert.equal(shouldRemindBackup(new Date(2026, 10, 17), "2026-01-01", "2026-12-17"), true, "30 days ago");

console.log("check-backup: ok");
