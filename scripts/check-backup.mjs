// Run: npm run check. Backups over real SQLite: round trip, merge, and refusing bad files.
import assert from "node:assert/strict";

import { createTestDataSource } from "./sqlite-harness.mjs";

const { SQLiteAccountRepository } = await import("@/infrastructure/database/repositories/sqlite-account.repository");
const { SQLiteCategoryRepository } = await import("@/infrastructure/database/repositories/sqlite-category.repository");
const { SQLiteTransactionRepository } = await import("@/infrastructure/database/repositories/sqlite-transaction.repository");
const { SQLiteBudgetRepository } = await import("@/infrastructure/database/repositories/sqlite-budget.repository");
const { SQLiteBackupRepository } = await import("@/infrastructure/database/repositories/sqlite-backup.repository");
const { SQLiteRepeatingRepository } = await import("@/infrastructure/database/repositories/sqlite-repeating.repository");
const { seedOnce } = await import("@/infrastructure/database/seed");
const { TransactionService } = await import("@/application/transaction.service");
const { BackupService } = await import("@/application/backup.service");
const { ValidationError, RepositoryError } = await import("@/application/errors");
const { parseBackup, shouldRemindBackup, hasOwnData } = await import("@/domain/backup");

/** A seeded phone with services. */
async function phone() {
  const ds = createTestDataSource();
  await seedOnce(ds);
  const accounts = new SQLiteAccountRepository(ds);
  const categories = new SQLiteCategoryRepository(ds);
  const txs = new TransactionService({ transactions: new SQLiteTransactionRepository(ds), accounts, categories, repeating: new SQLiteRepeatingRepository(ds) });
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
assert.deepEqual(counts, { accounts: 2, categories: 19, transactions: 2, repeatingPayments: 0, budgets: 1 });

// --- Replace on another phone gives exactly the same ledger
const b = await phone();
await b.txs.create({ type: "expense", amount: 1, accountId: b.cash.id, categoryId: b.food.id, date: "2026-12-01" });
const preview = await b.backups.preview(text);
assert.equal(preview.hereHasData, true);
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
  await settingsOf(from).update({ caughtUpTo: "2026-12-03", catchUpDraft: { items: Array(10).fill(item), quiet: ["2026-12-17"] }, ignoredRepeats: ["netflix"] });
  assert.deepEqual((await settingsOf(from).get()).ignoredRepeats, ["netflix"]);
  assert.equal((await settingsOf(from).get()).catchUpDraft.items.length, 10, "the list survives closing the app");
  const copy = parseBackup((await from.backups.export()).text);

  const restored = await phone();
  await restored.backups.replace(copy);
  const there = await settingsOf(restored).get();
  assert.equal(there.caughtUpTo, "2026-12-03");
  assert.deepEqual(there.catchUpDraft, { items: [], quiet: [] });
  assert.deepEqual(there.ignoredRepeats, []);

  const joined = await phone();
  await joined.txs.recordUnrecorded([{ accountId: joined.cash.id, amount: 50_00 }], "2026-12-01", "2026-12-01", 1);
  await joined.backups.merge(copy);
  for (const [p, count] of [[restored, 2], [joined, 3]]) {
    const all = await p.txs.unrecorded();
    assert.equal(all.length, count);
    const account = all[0].accountId;
    const taken = await p.txs.takeFromUnrecorded([all[0].id], { type: "expense", amount: 10_00, accountId: account, categoryId: (await p.categories.list({ kind: "expense" }))[0].id, date: "2026-12-01" });
    assert.equal(taken.left, all[0].amount - 10_00);
  }
  // A damaged list is dropped, not fatal
  await new SQLiteSettingsRepository(from.ds).set({ catchUpDraft: "{broken" });
  assert.deepEqual((await settingsOf(from).get()).catchUpDraft, { items: [], quiet: [] });
}

// --- Merge maps the other phone's seeded Cash/Food by name, and is idempotent
const c = await phone();
await c.txs.create({ type: "expense", amount: 99_00, accountId: c.cash.id, categoryId: c.food.id, date: "2026-12-10" });
const { added } = await c.backups.merge(parseBackup(text));
assert.deepEqual(added, { accounts: 1, categories: 0, transactions: 2, repeatingPayments: 0, budgets: 1 }, "only HDFC is new; Cash and categories match by name");
const merged = await ledger(c.repo);
assert.equal(merged.accounts.filter((x) => x.name === "Cash").length, 1);
assert.equal(merged.transactions.length, 3);
assert.ok(merged.transactions.every((t) => merged.accounts.some((x) => x.id === t.accountId)), "every transaction points at a real account");
const swiggy = merged.transactions.find((t) => t.note === "Swiggy");
assert.equal(swiggy.accountId, c.cash.id, "moved onto this phone's Cash");
assert.equal(swiggy.categoryId, c.food.id, "and this phone's Food");
assert.deepEqual((await c.backups.merge(parseBackup(text))).added, { accounts: 0, categories: 0, transactions: 0, repeatingPayments: 0, budgets: 0 });
assert.deepEqual(await ledger(c.repo), merged, "merging twice changes nothing");

// --- Merge and opening balances: a starter account at zero takes the backup's, any other keeps its own
{
  const from = await phone();
  await from.accounts.update(from.cash.id, { name: "Cash", type: "cash", openingBalance: 5_000_00 });
  await from.accounts.create({ name: "HDFC", type: "bank", openingBalance: 900_00 });
  await from.txs.create({ type: "expense", amount: 1_000_00, accountId: from.cash.id, categoryId: from.food.id, date: "2026-12-17" });
  const copy = parseBackup((await from.backups.export()).text);
  const here = await phone();
  await here.accounts.create({ name: "hdfc", type: "bank", openingBalance: 700_00 });
  const openings = async () => Object.fromEntries((await here.accounts.list()).map((x) => [x.name, x.openingBalance]));
  const first = await here.backups.merge(copy);
  assert.deepEqual([first.openingBalances, first.toCheck], [1, ["hdfc"]]);
  assert.deepEqual(await openings(), { Cash: 5_000_00, hdfc: 700_00 });
  assert.equal((await here.backups.merge(copy)).openingBalances, 0, "once");
  // The same account, edited here since: this phone's word stands
  await from.accounts.update(from.cash.id, { name: "Cash", type: "cash", openingBalance: 0 });
  const back = await from.backups.merge(copy);
  assert.deepEqual([back.openingBalances, back.toCheck], [0, []]);
}

// --- Names swapped since the backup: both accounts stay apart, and merging again adds nothing
{
  const balancesOf = async (p) => {
    const names = new Map((await p.accounts.list()).map((x) => [x.id, x.name]));
    return Object.fromEntries((await p.accounts.balances()).map((x) => [names.get(x.accountId), x.balance]));
  };
  const one = await phone();
  const hdfc = await one.accounts.create({ name: "HDFC", type: "bank", openingBalance: 100_00 });
  await one.txs.create({ type: "transfer", amount: 10_00, accountId: hdfc.id, toAccountId: one.cash.id, date: "2026-12-01" });
  const copy = parseBackup((await one.backups.export()).text);
  await one.txs.delete((await one.txs.list())[0].id);
  await one.accounts.delete(hdfc.id);
  await one.accounts.update(one.cash.id, { name: "HDFC", type: "cash" });
  assert.equal((await one.backups.merge(copy)).added.accounts, 1);
  assert.deepEqual(await balancesOf(one), { HDFC: 10_00, "HDFC (backup)": 90_00 });
  assert.deepEqual((await one.backups.merge(copy)).added, { accounts: 0, categories: 0, transactions: 0, repeatingPayments: 0, budgets: 0 });
}

// --- Repeating payments: round trip, merge, older files and damaged ones
{
  const { RepeatingService } = await import("@/application/repeating.service");
  const repeating = (p) =>
    new RepeatingService({ repeating: new SQLiteRepeatingRepository(p.ds), transactions: new SQLiteTransactionRepository(p.ds), accounts: p.accounts, categories: p.categories });
  const rentOn = (p, name = "Rent") => ({ type: "expense", name, amount: 15_000_00, accountId: p.cash.id, categoryId: p.food.id, unit: "month", every: 1, start: "2026-11-21" });

  const from = await phone();
  const rent = await repeating(from).create(rentOn(from));
  await repeating(from).pay(rent.id, "2026-11-21", { date: "2026-11-22" });
  await repeating(from).create({ ...rentOn(from, "Gym"), start: "2026-12-03" });
  const exported = await from.backups.export();
  assert.equal(exported.counts.repeatingPayments, 2);
  const copy = parseBackup(exported.text);

  const restored = await phone();
  await repeating(restored).create(rentOn(restored, "Gone"));
  await restored.backups.replace(copy);
  assert.deepEqual(await ledger(restored.repo), await ledger(from.repo), "replace = identical, links included");

  // Merged into a phone with its own Rent, still due: matched by name, and the payment settles it
  const other = await phone();
  const own = await repeating(other).create(rentOn(other, " rent "));
  assert.deepEqual((await repeating(other).comingUp("2026-11-25")).items.map((i) => i.due), ["2026-11-21"]);
  assert.equal((await other.backups.merge(copy)).added.repeatingPayments, 1, "only Gym is new");
  const joined = await ledger(other.repo);
  const gym = joined.repeatingPayments.find((r) => r.name === "Gym");
  assert.deepEqual([gym.accountId, gym.categoryId], [other.cash.id, other.food.id], "moved onto this phone's Cash and Food");
  assert.deepEqual([joined.transactions[0].repeatingId, joined.transactions[0].repeatingDue], [own.id, "2026-11-21"], "it pays this phone's Rent");
  assert.deepEqual((await repeating(other).comingUp("2026-11-25")).items.map((i) => [i.payment.name, i.due]), [["Gym", "2026-12-03"], ["rent", "2026-12-21"]]);
  assert.equal((await repeating(other).get(own.id)).nextDue, "2026-11-21", "existing records never change");
  assert.deepEqual((await other.backups.merge(copy)).added, { accounts: 0, categories: 0, transactions: 0, repeatingPayments: 0, budgets: 0 });
  assert.deepEqual(await ledger(other.repo), joined, "merging twice changes nothing");
  // Into an empty phone the link comes along
  const empty = await phone();
  await empty.backups.merge(copy);
  assert.equal((await ledger(empty.repo)).transactions[0].repeatingId, rent.id);

  // An older backup restored, then a newer one merged: what was paid in between is paid
  const behind = await phone();
  const before = JSON.parse(exported.text);
  before.data.transactions = [];
  await behind.backups.replace(parseBackup(JSON.stringify(before)));
  assert.equal((await repeating(behind).comingUp("2026-11-25")).items[0].due, "2026-11-21");
  await behind.backups.merge(copy);
  assert.deepEqual(await ledger(behind.repo), await ledger(from.repo));
  // Both phones paid that date: this phone's stays, the other is kept as a plain expense
  const both = await phone();
  await both.backups.replace(parseBackup(JSON.stringify(before)));
  await repeating(both).pay(rent.id, "2026-11-21", { date: "2026-11-23" });
  await both.backups.merge(copy);
  assert.deepEqual((await ledger(both.repo)).transactions.map((t) => t.repeatingDue).sort(), ["2026-11-21", null]);

  // Version 3 files (no dates on transactions) still restore and merge
  const v3 = JSON.parse(exported.text);
  v3.version = 3;
  for (const t of v3.data.transactions) delete t.repeatingDue;
  await restored.backups.replace(parseBackup(JSON.stringify(v3)));
  assert.deepEqual((await ledger(restored.repo)).transactions.map((t) => [t.repeatingId, t.repeatingDue]), [[rent.id, null]]);

  // with an entry added by hand still paying its date, as that version worked it out
  v3.data.repeatingPayments.find((p) => p.id === rent.id).nextDue = "2026-12-21";
  v3.data.transactions.push({ ...v3.data.transactions[0], id: "by-hand", repeatingId: null, date: "2026-12-20", note: "rent" });
  await restored.backups.replace(parseBackup(JSON.stringify(v3)));
  assert.deepEqual((await repeating(restored).comingUp("2026-12-25")).items.map((i) => [i.payment.name, i.due]), [["Gym", "2026-12-03"], ["Rent", "2027-01-21"]]);

  // A file from before repeating payments still restores
  const old = JSON.parse(text);
  old.version = 2;
  delete old.data.repeatingPayments;
  for (const t of old.data.transactions) delete t.repeatingId, delete t.repeatingDue;
  await restored.backups.replace(parseBackup(JSON.stringify(old)));
  const afterOld = await ledger(restored.repo);
  assert.deepEqual([afterOld.repeatingPayments.length, afterOld.transactions.length], [0, 2]);

  const broken = (change) => {
    const f = JSON.parse(exported.text);
    change(f.data);
    return () => parseBackup(JSON.stringify(f));
  };
  assert.throws(broken((d) => (d.repeatingPayments[0].accountId = "nowhere")), /repeating payment points at a missing account/);
  assert.throws(broken((d) => (d.transactions[0].repeatingId = "nowhere")), /missing repeating payment/);
  assert.throws(broken((d) => (d.repeatingPayments[0].every = 0)), /damaged/);
  assert.throws(broken((d) => (d.repeatingPayments[0].categoryId = null)), /damaged/);
  assert.throws(broken((d) => d.repeatingPayments.push(d.repeatingPayments[0])), /share an id/);

  assert.throws(broken((d) => d.transactions.push({ ...d.transactions[0], id: "copy" })), /payments for one date/);
  assert.throws(broken((d) => (d.transactions[0].repeatingId = null)), /date of nothing/);

  // Delete all data takes them too
  await from.backups.reset();
  const wiped = await ledger(from.repo);
  assert.deepEqual([wiped.repeatingPayments.length, wiped.transactions.length], [0, 0]);
}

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
refused(variant((f) => (f.version = 5)), /different version/);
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
    return { ...Object.fromEntries(["accounts", "categories", "transactions", "repeatingPayments", "budgets"].map((k) => [k, plain(d[k])])), settings: d.settings };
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

// --- Audit fixes: files the app would never produce are refused
{
  const incomeId = file.data.categories.find((c) => c.kind === "income").id;
  const spend = (f) => f.data.transactions.find((t) => t.type === "expense");
  refused(variant((f) => (spend(f).categoryId = incomeId)), /other kind/);
  refused(variant((f) => f.data.budgets.push({ id: incomeId, categoryId: incomeId, amount: 100 })), /income category/);
  refused(variant((f) => f.data.budgets.push({ id: "wrong", categoryId: a.food.id, amount: 100 })), /wrong id/);
  refused(variant((f) => f.data.settings.push({ key: "theme", value: "dark" }, { key: "theme", value: "light" })), /share an id/);
  refused(variant((f) => f.data.settings.push({ key: "cycleStartDay", value: "99" })), /damaged/);
  refused(variant((f) => (f.data.accounts[0].createdAt = null)), /damaged/);
  refused(variant((f) => (f.data.accounts = [])), /no accounts/);
  assert.doesNotThrow(() => parseBackup(variant((f) => f.data.settings.push({ key: "cycleStartDay", value: "28" }))));

  // What the app can export it can restore: an export over the limit is refused, not written
  await assert.rejects(a.backups.export(new Date(), 100), ValidationError);

  // The merge preview says which balances change; the replace one counts what is here
  const fresh = await phone();
  const { balanceChanges, here } = await fresh.backups.preview(text);
  assert.deepEqual(balanceChanges, []); // the backup's Cash starts at zero too
  const rich = await phone();
  await rich.accounts.update(rich.cash.id, { name: "Cash", type: "cash", openingBalance: 5_000_00 });
  const richText = (await rich.backups.export()).text;
  assert.deepEqual((await fresh.backups.preview(richText)).balanceChanges, [{ name: "Cash", by: 5_000_00 }]);
  assert.deepEqual(here, { accounts: 1, categories: 19, transactions: 0, repeatingPayments: 0, budgets: 0 });
}

// --- A file from a phone whose clock or time zone was ahead is still restorable; the preview counts those rows
{
  const ahead = variant((f) => (f.data.transactions.find((t) => t.type === "expense").date = "2099-01-01"));
  assert.doesNotThrow(() => parseBackup(ahead), "used to be refused as damaged");
  const target = await phone();
  assert.equal((await target.backups.preview(ahead)).futureDated, 1);
  assert.equal((await target.backups.preview(text)).futureDated, 0);
}

// --- An export is checked like a restore, and start-up repairs fix rows older versions left behind
{
  const { REPAIRS } = await import("@/infrastructure/database/repair");
  const old = await phone();
  const salaryId = (await old.categories.list({ kind: "income" }))[0].id;
  old.ds.client.prepare("INSERT INTO budgets (id, category_id, amount) VALUES (?, ?, 100)").run(salaryId, salaryId);
  await assert.rejects(old.backups.export(), /can be restored.*income category/);
  old.ds.client.exec(REPAIRS);
  assert.ok(parseBackup((await old.backups.export()).text), "after the repair the export restores");
  assert.equal(old.ds.client.prepare("SELECT COUNT(*) AS n FROM budgets WHERE category_id = ?").get(salaryId).n, 0);
}

// --- Backup reminder
assert.equal(shouldRemindBackup(null, null, "2026-12-17"), false, "nothing to lose yet");
assert.equal(shouldRemindBackup(null, "2026-12-12", "2026-12-17"), false, "under a week of history");
assert.equal(shouldRemindBackup(null, "2026-12-10", "2026-12-17"), true);
assert.equal(shouldRemindBackup(new Date(2026, 10, 20), "2026-01-01", "2026-12-17"), false, "27 days ago");
assert.equal(shouldRemindBackup(new Date(2026, 10, 17), "2026-01-01", "2026-12-17"), true, "30 days ago");

// --- The merge preview says what will come back (N13), and when a phone has data of its own (N16)
{
  const fresh = await phone();
  const p1 = await fresh.backups.preview(text);
  assert.deepEqual(p1.willAdd, { accounts: 1, categories: 0, transactions: 2, repeatingPayments: 0, budgets: 1 }, "what a merge would add");
  assert.equal(p1.hereHasData, false, "starter Cash and categories aren't the person's data");
  const gone = (await a.txs.list())[0];
  await a.txs.delete(gone.id);
  assert.equal((await a.backups.preview(text)).willAdd.transactions, 1, "a transaction deleted since the backup comes back");
  const c = { accounts: 1, categories: 19, transactions: 0, repeatingPayments: 0, budgets: 0 };
  assert.equal(hasOwnData(c), false);
  assert.equal(hasOwnData({ ...c, accounts: 2 }), true, "a second account");
  assert.equal(hasOwnData({ ...c, budgets: 1 }), true, "a budget alone");
  assert.equal(hasOwnData({ ...c, repeatingPayments: 1 }), true, "a repeating payment alone");
}

console.log("check-backup: ok");
