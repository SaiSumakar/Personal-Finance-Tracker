// Run: npm run check. Real SQLite (node:sqlite) with the app's migrations, CHECKs and foreign keys.
import assert from "node:assert/strict";

import { createTestDataSource } from "./sqlite-harness.mjs";
import { setClock } from "./fixed-clock.mjs";

// The fixtures run into 2027; future dates are refused.
setClock("2027-12-31T12:00:00");

const { SQLiteAccountRepository } = await import("@/infrastructure/database/repositories/sqlite-account.repository");
const { SQLiteCategoryRepository } = await import("@/infrastructure/database/repositories/sqlite-category.repository");
const { SQLiteTransactionRepository } = await import("@/infrastructure/database/repositories/sqlite-transaction.repository");
const { SQLiteBudgetRepository } = await import("@/infrastructure/database/repositories/sqlite-budget.repository");
const { SQLiteSettingsRepository } = await import("@/infrastructure/database/repositories/sqlite-settings.repository");
const { seedOnce } = await import("@/infrastructure/database/seed");
const { SettingsService } = await import("@/application/settings.service");
const { ValidationError, errorChainText } = await import("@/application/errors");

/** Asserts the promise fails with an error whose chain mentions `pattern` (Drizzle wraps SQLite errors). */
const failsWith = (promise, pattern, why) =>
  assert.rejects(promise, (error) => pattern.test(errorChainText(error)), why);
const { transactionInputSchema } = await import("@/domain/schemas");

const ds = createTestDataSource();
const accountsRepo = new SQLiteAccountRepository(ds);
const categoriesRepo = new SQLiteCategoryRepository(ds);
const txRepo = new SQLiteTransactionRepository(ds);
const budgetsRepo = new SQLiteBudgetRepository(ds);
const settingsRepo = new SQLiteSettingsRepository(ds);

// --- Seed: once, and never again even after everything is archived
await seedOnce(ds);
// Later launches only read the flag: no exclusive transaction, which opens a connection of its own.
await seedOnce({ ...ds, exclusive: () => assert.fail("seeded already") });
const seededAccounts = await accountsRepo.list();
assert.deepEqual(seededAccounts.map((a) => a.name), ["Cash"]);
const expenseCats = await categoriesRepo.list({ kind: "expense" });
const incomeCats = await categoriesRepo.list({ kind: "income" });
assert.equal(expenseCats.length, 13);
assert.equal(incomeCats.length, 6);
assert.equal(expenseCats[0].name, "Food");

const cash = seededAccounts[0];
const food = expenseCats.find((c) => c.name === "Food");
const rent = expenseCats.find((c) => c.name === "Rent");
const salary = incomeCats.find((c) => c.name === "Salary");

// --- Accounts
const bank = await accountsRepo.create({ name: "HDFC", type: "bank", openingBalance: 10_000_00, colorIndex: 1 });
const card = await accountsRepo.create({ name: "Credit card", type: "card", openingBalance: -2_000_00, colorIndex: 2 });
assert.ok(bank.createdAt instanceof Date);
await failsWith(
  accountsRepo.create({ name: "hdfc", type: "bank", openingBalance: 0, colorIndex: 0 }),
  /UNIQUE/,
  "account names are unique ignoring case",
);

// --- Transactions go through the zod schema, like the services will
const add = (input) => txRepo.create(transactionInputSchema.parse(input));
await add({ type: "income", amount: 62_000_00, accountId: bank.id, categoryId: salary.id, date: "2026-12-01" });
await add({ type: "expense", amount: 420_50, accountId: cash.id, categoryId: food.id, date: "2026-12-17", note: "Swiggy 50%_off" });
await add({ type: "expense", amount: 15_000_00, accountId: bank.id, categoryId: rent.id, date: "2026-12-31" });
await add({ type: "transfer", amount: 5_000_00, accountId: bank.id, toAccountId: cash.id, date: "2027-01-01" });
await add({ type: "transfer", amount: 1_000_00, accountId: bank.id, toAccountId: card.id, date: "2026-12-20" });
await add({ type: "expense", amount: 799_00, accountId: card.id, categoryId: food.id, date: "2026-12-18" });

// --- Derived balances
const balances = Object.fromEntries((await accountsRepo.balances()).map((b) => [b.accountId, b.balance]));
assert.equal(balances[cash.id], 0 - 420_50 + 5_000_00);
assert.equal(balances[bank.id], 10_000_00 + 62_000_00 - 15_000_00 - 5_000_00 - 1_000_00);
assert.equal(balances[card.id], -2_000_00 + 1_000_00 - 799_00);
const total = Object.values(balances).reduce((a, b) => a + b, 0);
{
  // Only what is dated from the opening balance's day on counts, on both sides of a transfer; deleted rows never do.
  const from = await accountsRepo.create({ name: "From", type: "bank", openingBalance: 100, balanceAsOf: "2026-12-10" });
  const to = await accountsRepo.create({ name: "To", type: "bank", openingBalance: 7 });
  const entry = { accountId: from.id };
  const added = [
    await add({ ...entry, type: "transfer", toAccountId: to.id, amount: 10, date: "2026-12-10" }),
    await add({ ...entry, type: "transfer", toAccountId: to.id, amount: 20, date: "2026-12-09" }),
    await add({ ...entry, type: "expense", categoryId: food.id, amount: 5, date: "2026-12-11" }),
  ];
  const of = async (id) => (await accountsRepo.balances()).find((b) => b.accountId === id).balance;
  assert.deepEqual([await of(from.id), await of(to.id)], [85, 37]);
  await txRepo.delete(added[2].id);
  assert.equal(await of(from.id), 90);
  await txRepo.apply({ remove: added.map((t) => t.id), add: [] });
  assert.equal(await of(to.id), 7, "an account nothing uses has its opening balance");
  await accountsRepo.delete(from.id);
  await accountsRepo.delete(to.id);
}
// Transfers move money without creating or destroying it.
assert.equal(total, 10_000_00 - 2_000_00 + 62_000_00 - 420_50 - 15_000_00 - 799_00);

// --- Database CHECKs hold even when the schema is bypassed
const raw = (values) => txRepo.create({ toAccountId: null, categoryId: null, note: null, ...values });
await failsWith(raw({ type: "transfer", amount: 100, accountId: bank.id, toAccountId: cash.id, categoryId: food.id, date: "2026-12-17" }), /CHECK/);
await failsWith(raw({ type: "transfer", amount: 100, accountId: bank.id, toAccountId: bank.id, date: "2026-12-17" }), /CHECK/);
await failsWith(raw({ type: "expense", amount: 100, accountId: bank.id, date: "2026-12-17" }), /CHECK/, "expense needs a category");
await failsWith(raw({ type: "expense", amount: 12.5, accountId: bank.id, categoryId: food.id, date: "2026-12-17" }), /CHECK/, "no fractional paise");
await failsWith(raw({ type: "expense", amount: 0, accountId: bank.id, categoryId: food.id, date: "2026-12-17" }), /CHECK/);
await failsWith(raw({ type: "expense", amount: 100, accountId: bank.id, categoryId: food.id, date: "2026-12-17T10:00:00Z" }), /CHECK/);
await failsWith(raw({ type: "expense", amount: 100, accountId: "missing", categoryId: food.id, date: "2026-12-17" }), /FOREIGN KEY/);

// --- Listing and filters
const december = await txRepo.list({ range: { start: "2026-12-01", end: "2027-01-01" } });
assert.equal(december.length, 5, "half-open: 31 Dec in, 1 Jan out");
assert.deepEqual(december.map((t) => t.date), ["2026-12-31", "2026-12-20", "2026-12-18", "2026-12-17", "2026-12-01"]);
const cashActivity = await txRepo.list({ accountIds: [cash.id] });
assert.equal(cashActivity.length, 2, "includes transfers into the account");
assert.equal((await txRepo.list({ search: "50%_" })).length, 1, "search matches % and _ literally");
assert.equal((await txRepo.list({ search: "swiggy" })).length, 1, "search ignores case");
assert.equal((await txRepo.list({ categoryIds: [food.id], types: ["expense"] })).length, 2);

// --- Delete + undo restores the same row
const swiggy = (await txRepo.list({ search: "swiggy" }))[0];
const deleted = await txRepo.delete(swiggy.id);
assert.equal(deleted.id, swiggy.id);
assert.equal(await txRepo.getById(swiggy.id), null);
const restored = await txRepo.restore(swiggy.id, false);
assert.deepEqual([restored.id, restored.createdAt.getTime()], [swiggy.id, swiggy.createdAt.getTime()]);
assert.equal(await txRepo.delete("missing"), null);

// --- Accounts in use can't be deleted; unused ones can
assert.equal(await accountsRepo.hasTransactions(card.id), true);
await failsWith(accountsRepo.delete(card.id), /FOREIGN KEY/);
const spare = await accountsRepo.create({ name: "Spare", type: "wallet", openingBalance: 0, colorIndex: 0 });
assert.equal(await accountsRepo.hasTransactions(spare.id), false);
await accountsRepo.delete(spare.id);
await accountsRepo.setArchived(card.id, true);
assert.equal((await accountsRepo.list()).some((a) => a.id === card.id), false);
assert.equal((await accountsRepo.list({ includeArchived: true })).some((a) => a.id === card.id), true);

// --- Budgets: one per category, setting again replaces
await budgetsRepo.upsert({ categoryId: null, amount: 50_000_00 });
await budgetsRepo.upsert({ categoryId: null, amount: 40_000_00 });
await budgetsRepo.upsert({ categoryId: food.id, amount: 8_000_00 });
assert.deepEqual((await budgetsRepo.list()).map((b) => b.amount).sort(), [40_000_00, 8_000_00].sort());

// --- Merge moves transactions and drops the merged category (and its budget) atomically
const groceries = expenseCats.find((c) => c.name === "Groceries");
await categoriesRepo.merge(food.id, groceries.id);
assert.equal(await categoriesRepo.getById(food.id), null);
assert.equal((await txRepo.list({ categoryIds: [groceries.id] })).length, 2);
assert.equal((await budgetsRepo.list()).length, 1, "food budget went with food");

// A failing merge leaves everything as it was
await failsWith(categoriesRepo.merge(groceries.id, "missing"), /missing/);
assert.ok(await categoriesRepo.getById(groceries.id), "rolled back");
assert.equal((await txRepo.list({ categoryIds: [groceries.id] })).length, 2);

// --- Settings service
const settingsService = new SettingsService(settingsRepo);
const defaults = await settingsService.get();
assert.equal(defaults.hideBalances, false);
assert.equal(defaults.showQuickCards, true, "quick cards are on until switched off");
assert.equal((await settingsService.update({ showQuickCards: false })).showQuickCards, false);
assert.equal((await settingsService.update({ showQuickCards: true })).showQuickCards, true);
assert.equal(defaults.budgetTipDismissed, false, "the budget tip shows until it is closed");
await settingsService.update({ budgetTipDismissed: true });
assert.equal((await settingsService.get()).budgetTipDismissed, true, "closing the budget tip is remembered");
const updated = await settingsService.update({ hideBalances: true, cycleStartDay: 25, lastBackupAt: new Date("2026-12-01T10:00:00Z") });
assert.equal(updated.hideBalances, true);
assert.equal(updated.cycleStartDay, 25);
assert.equal(updated.lastBackupAt.toISOString(), "2026-12-01T10:00:00.000Z");
await assert.rejects(settingsService.update({ cycleStartDay: 31 }), ValidationError);
await assert.rejects(settingsService.update({ theme: "neon" }), ValidationError);
// A corrupted stored value falls back to its default instead of breaking the app
await settingsRepo.set({ cycleStartDay: "banana", theme: "neon" });
const recovered = await settingsService.get();
assert.equal(recovered.cycleStartDay, 1);
assert.equal(recovered.theme, "system");
assert.equal(recovered.hideBalances, true, "other keys untouched");

console.log("check-repositories: ok");
