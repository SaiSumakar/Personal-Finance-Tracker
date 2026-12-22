// Run: npm run check. Services over real SQLite: the rules a person meets when entering data.
import assert from "node:assert/strict";

import { createTestDataSource } from "./sqlite-harness.mjs";
import { setClock } from "./fixed-clock.mjs";

// The fixtures run into 2027; future dates are refused.
setClock("2027-12-31T12:00:00");

const { SQLiteAccountRepository } = await import("@/infrastructure/database/repositories/sqlite-account.repository");
const { SQLiteCategoryRepository } = await import("@/infrastructure/database/repositories/sqlite-category.repository");
const { SQLiteTransactionRepository } = await import("@/infrastructure/database/repositories/sqlite-transaction.repository");
const { seedOnce } = await import("@/infrastructure/database/seed");
const { AccountService } = await import("@/application/account.service");
const { CategoryService } = await import("@/application/category.service");
const { BudgetService } = await import("@/application/budget.service");
const { SQLiteBudgetRepository } = await import("@/infrastructure/database/repositories/sqlite-budget.repository");
const { TransactionService } = await import("@/application/transaction.service");
const { SQLiteRepeatingRepository } = await import("@/infrastructure/database/repositories/sqlite-repeating.repository");
const { ConflictError, NotFoundError, ValidationError } = await import("@/application/errors");

const ds = createTestDataSource();
await seedOnce(ds);
const accountsRepo = new SQLiteAccountRepository(ds);
const categoriesRepo = new SQLiteCategoryRepository(ds);
const accounts = new AccountService(accountsRepo);
const categories = new CategoryService(categoriesRepo, new SQLiteBudgetRepository(ds));
const txs = new TransactionService({
  transactions: new SQLiteTransactionRepository(ds),
  accounts: accountsRepo,
  categories: categoriesRepo,
  repeating: new SQLiteRepeatingRepository(ds),
});

const fails = (promise, Type, field) =>
  assert.rejects(promise, (error) => {
    assert.ok(error instanceof Type, `expected ${Type.name}, got ${error?.name}: ${error?.message}`);
    if (field) assert.ok(field in error.fields, `expected a message for ${field}, got ${JSON.stringify(error.fields)}`);
    return true;
  });

const [cash] = await accounts.list();
const food = (await categories.list({ kind: "expense" })).find((c) => c.name === "Food");
const salary = (await categories.list({ kind: "income" })).find((c) => c.name === "Salary");
const day = "2026-12-17";

// --- Transactions
const lunch = await txs.create({ type: "expense", amount: 250_00, accountId: cash.id, categoryId: food.id, date: day, note: "Swiggy" });
assert.equal(lunch.amount, 250_00);
await fails(txs.create({ type: "expense", amount: 0, accountId: cash.id, categoryId: food.id, date: day }), ValidationError, "amount");
await fails(txs.create({ type: "expense", amount: 100, accountId: cash.id, categoryId: salary.id, date: day }), ValidationError, "categoryId");
await fails(txs.create({ type: "expense", amount: 100, accountId: "gone", categoryId: food.id, date: day }), ValidationError, "accountId");
await fails(txs.create({ type: "income", amount: 100, accountId: cash.id, categoryId: "gone", date: day }), ValidationError, "categoryId");

// Made through the repository: an account from before balances had a day, so every entry counts.
const bank = await accountsRepo.create({ name: "HDFC", type: "bank", openingBalance: 1_000_00, colorIndex: 0 });
await txs.create({ type: "transfer", amount: 500_00, accountId: bank.id, toAccountId: cash.id, date: day });
const balances = Object.fromEntries((await accounts.list()).map((a) => [a.name, a.balance]));
assert.deepEqual(balances, { Cash: -250_00 + 500_00, HDFC: 1_000_00 - 500_00 });

// A balance typed in today already holds anything dated earlier; entries from today on still move it.
const shopping = (await categories.list({ kind: "expense" })).find((c) => c.name === "Shopping");
const typedIn = await accounts.create({ name: "Purse", type: "wallet", openingBalance: 300_00 });
assert.equal(typedIn.balanceAsOf, "2027-12-31");
await txs.create({ type: "expense", amount: 50_00, accountId: typedIn.id, categoryId: shopping.id, date: day });
await txs.create({ type: "income", amount: 40_00, accountId: typedIn.id, categoryId: salary.id, date: day });
await txs.create({ type: "expense", amount: 20_00, accountId: typedIn.id, categoryId: shopping.id, date: "2027-12-31" });
const typedInBalance = async () => (await accounts.list()).find((a) => a.id === typedIn.id).balance;
assert.equal(await typedInBalance(), 300_00 - 20_00);
await accounts.update(typedIn.id, { name: "Purse", type: "wallet", openingBalance: 500_00 });
assert.equal(await typedInBalance(), 500_00 - 20_00, "editing keeps the day");

// Edit keeps the id; switching the type to income needs an income category
const edited = await txs.update(lunch.id, { type: "expense", amount: 300_00, accountId: cash.id, categoryId: food.id, date: day });
assert.equal(edited.id, lunch.id);
assert.equal(edited.amount, 300_00);
await fails(txs.update(lunch.id, { type: "income", amount: 300_00, accountId: cash.id, categoryId: food.id, date: day }), ValidationError, "categoryId");
await fails(txs.update("gone", { type: "expense", amount: 1, accountId: cash.id, categoryId: food.id, date: day }), NotFoundError);

// Delete + Undo
const removed = await txs.delete(lunch.id);
await fails(txs.get(lunch.id), NotFoundError);
await txs.restore(removed);
assert.equal((await txs.get(lunch.id)).amount, 300_00);
await fails(txs.delete("gone"), NotFoundError);

// Archived accounts and categories: not for new entries, but an edit may keep them
await accounts.setArchived(bank.id, true);
await fails(txs.create({ type: "transfer", amount: 100, accountId: bank.id, toAccountId: cash.id, date: day }), ValidationError, "accountId");
const [oldTransfer] = await txs.list({ types: ["transfer"] });
await txs.update(oldTransfer.id, { type: "transfer", amount: 600_00, accountId: bank.id, toAccountId: cash.id, date: day, note: "fixed" });
await accounts.setArchived(bank.id, false);

// A list saved together: all or nothing, and one Undo
const size = async () => (await txs.list()).length;
const start = await size();
const entryOf = (amount, extra = {}) => ({ type: "expense", amount, accountId: cash.id, categoryId: food.id, date: day, ...extra });
await fails(txs.createAll([entryOf(100), entryOf(0)]), ValidationError, "amount");
await fails(txs.createAll([entryOf(100), entryOf(200, { categoryId: "gone" })]), ValidationError, "categoryId");
assert.equal(await size(), start, "one bad entry: none saved");
const batch = await txs.createAll([entryOf(100), entryOf(200, { note: "Shirt" })]);
assert.deepEqual(batch.map((t) => [t.amount, t.note]), [[100, null], [200, "Shirt"]]);
await txs.deleteAll(batch.map((t) => t.id));
assert.equal(await size(), start);

// Unrecorded money: balance corrected, then sorted out bit by bit without moving the balance
const { UNRECORDED_ID } = await import("@/domain/catch-up");
const cashNow = async () => (await accounts.list()).find((a) => a.id === cash.id).balance;
const spentAll = async () => (await txs.list({ types: ["expense"] })).reduce((t, x) => t + x.amount, 0);
const balanceBefore = await cashNow();
const [u] = await txs.recordUnrecorded([{ accountId: cash.id, amount: 1200_00 }], "2026-12-16", "2026-12-19", 1);
assert.equal(await cashNow(), balanceBefore - 1200_00);
const spentWith = await spentAll();
const shirt = { type: "expense", amount: 1100_00, accountId: cash.id, categoryId: food.id, date: "2026-12-17", note: "Shirt" };
await fails(txs.takeFromUnrecorded([u.id], { ...shirt, amount: 1200_01 }), ValidationError, "amount");
await fails(txs.takeFromUnrecorded([u.id], { ...shirt, accountId: bank.id }), ValidationError);
await fails(txs.takeFromUnrecorded([u.id], { ...shirt, categoryId: UNRECORDED_ID }), ValidationError, "categoryId");
const part = await txs.takeFromUnrecorded([u.id], shirt);
assert.deepEqual([part.left, part.extra], [100_00, 0]);
assert.deepEqual((await txs.unrecorded()).map((t) => [t.id, t.amount, t.date]), [[u.id, 100_00, "2026-12-19"]], "the rest stays");
const rest = await txs.takeFromUnrecorded([u.id], { ...shirt, amount: 100_00, note: null });
assert.equal(rest.left, 0);
assert.deepEqual(await txs.unrecorded(), [], "gone at zero");
assert.equal(await cashNow(), balanceBefore - 1200_00, "balance never moved");
assert.equal(await spentAll(), spentWith, "nor did the total");
await txs.undoTake(rest);
await txs.undoTake(part);
assert.deepEqual((await txs.unrecorded()).map((t) => [t.id, t.amount]), [[u.id, 1200_00]], "undone in reverse");
// Added with the + button: a dearer item takes all that is left
const dear = await txs.takeFromUnrecorded([u.id], { ...shirt, amount: 1500_00 }, true);
assert.deepEqual([dear.left, dear.extra, dear.originals.map((o) => o.amount)], [0, 300_00, [1200_00]], "₹300 more than was waiting left the balance");
assert.equal(await cashNow(), balanceBefore - 1500_00);
await txs.undoTake(dear);
// Split over two months, one expense can take from both parts, and only as much as it needs
{
  const parts = await txs.recordUnrecorded([{ accountId: cash.id, amount: 600_00 }], "2027-01-30", "2027-02-02", 1);
  assert.equal(parts.length, 2);
  const [before, spent] = [await cashNow(), await spentAll()];
  const both = await txs.takeFromUnrecorded(parts.map((x) => x.id), { ...shirt, amount: 500_00, date: "2027-01-30" });
  assert.deepEqual([both.left, await cashNow(), await spentAll()], [100_00, before, spent], "nothing counted twice");
  await txs.undoTake(both);
  assert.deepEqual((await txs.unrecorded()).filter((x) => x.date > "2027").map((x) => x.amount), [300_00, 300_00]);
  const one = await txs.takeFromUnrecorded(parts.map((x) => x.id), { ...shirt, amount: 100_00, date: "2027-01-30" });
  assert.deepEqual([one.originals.length, one.left], [1, 500_00]);
  await txs.undoTake(one);
  await txs.deleteAll(parts.map((x) => x.id));
}
// Renamed, or archived before this was refused (older data), it is still the same category; it can't become income
await categories.update(UNRECORDED_ID, { name: "Mystery", kind: "expense", colorIndex: 6 });
// The balance check relies on it: no archiving, merging away or deleting
await fails(categories.setArchived(UNRECORDED_ID, true), ConflictError);
await fails(categories.merge(UNRECORDED_ID, food.id), ConflictError);
await fails(categories.delete(UNRECORDED_ID), ConflictError);
assert.equal(await categories.canDelete(UNRECORDED_ID), false);
assert.equal((await categories.get(UNRECORDED_ID)).archivedAt, null, "still active");
assert.equal((await txs.unrecorded()).length, 1, "nothing moved");
await categoriesRepo.setArchived(UNRECORDED_ID, true);
await categories.setArchived(UNRECORDED_ID, false); // unarchiving is fine
await categoriesRepo.setArchived(UNRECORDED_ID, true);
const [again] = await txs.recordUnrecorded([{ accountId: cash.id, amount: 100 }], day, day, 1);
assert.equal(again.categoryId, UNRECORDED_ID);
assert.equal((await categories.get(UNRECORDED_ID)).name, "Mystery");
await txs.deleteAll([again.id, u.id]);
await fails(categories.update(UNRECORDED_ID, { name: "Mystery", kind: "income", colorIndex: 6 }), ConflictError);
// Someone's own "Unrecorded" category doesn't get in the way (Unrecorded gone, as in older data)
await categoriesRepo.delete(UNRECORDED_ID);
const own = await categories.create({ name: "unrecorded", kind: "expense" });
await txs.deleteAll((await txs.recordUnrecorded([{ accountId: cash.id, amount: 100 }], day, day, 1)).map((t) => t.id));
assert.equal((await categories.get(UNRECORDED_ID)).name, "Unrecorded money");
await categoriesRepo.delete(UNRECORDED_ID);
await categories.delete(own.id);

// History for quick entry: newest first, last 60 days only
await txs.create({ type: "expense", amount: 100, accountId: cash.id, categoryId: food.id, date: "2026-09-01" });
const history = await txs.history(day);
assert.ok(history.every((h) => h.date >= "2026-10-18"));
assert.equal(history[0].date, day);

// --- Accounts
await fails(accounts.create({ name: "hdfc", type: "bank" }), ConflictError);
await fails(accounts.create({ name: "", type: "bank" }), ValidationError, "name");
await fails(accounts.delete(cash.id), ConflictError); // has transactions
assert.equal(await accounts.canDelete(cash.id), false);
const wallet = await accounts.create({ name: "Paytm", type: "wallet" });
assert.equal(await accounts.canDelete(wallet.id), true);
await accounts.delete(wallet.id);
// Always keep one active account
await accounts.setArchived(typedIn.id, true);
await accounts.setArchived(bank.id, true);
await fails(accounts.setArchived(cash.id, true), ConflictError);
await accounts.setArchived(bank.id, false);
await accounts.setArchived(typedIn.id, false);
const renamed = await accounts.update(bank.id, { name: "HDFC Savings", type: "bank", openingBalance: 2_000_00 });
assert.equal(renamed.name, "HDFC Savings");
// Changing the opening balance moves the derived balance by the same amount
assert.equal((await accounts.list()).find((a) => a.id === bank.id).balance, 2_000_00 - 600_00);

// --- Categories
await fails(categories.create({ name: "FOOD", kind: "expense" }), ConflictError);
const tea = await categories.create({ name: "Tea", kind: "expense", colorIndex: 3 });
await categories.update(tea.id, { name: "Tea", kind: "income", colorIndex: 3 }); // unused: kind may change
await categories.update(tea.id, { name: "Chai", kind: "expense", colorIndex: 4 });
await txs.create({ type: "expense", amount: 20_00, accountId: cash.id, categoryId: tea.id, date: day });
await fails(categories.update(tea.id, { name: "Chai", kind: "income", colorIndex: 4 }), ConflictError);
await fails(categories.delete(tea.id), ConflictError);
await fails(categories.merge(tea.id, salary.id), ValidationError);
await fails(categories.merge(tea.id, tea.id), ValidationError);
// The merge question counts what moves: live transactions only
const gone = await txs.create({ type: "expense", amount: 5_00, accountId: cash.id, categoryId: tea.id, date: day });
await txs.deleteAll([gone.id]);
assert.deepEqual(await categories.usage(tea.id), { transactions: 1, repeating: 0 });
await categories.merge(tea.id, food.id);
await fails(categories.get(tea.id), NotFoundError);
assert.equal((await txs.list({ categoryIds: [food.id] })).length, 3, "lunch, September, merged chai");
const unused = await categories.create({ name: "Pets", kind: "expense" });
await categories.delete(unused.id);
await categories.setArchived(food.id, true);
assert.ok(!(await categories.list({ kind: "expense" })).some((c) => c.id === food.id));
await fails(txs.create({ type: "expense", amount: 100, accountId: cash.id, categoryId: food.id, date: day }), ValidationError, "categoryId");

// --- Repeating payments
{
  const { RepeatingService } = await import("@/application/repeating.service");
  const txRepo = new SQLiteTransactionRepository(ds);
  const repo = new SQLiteRepeatingRepository(ds);
  const repeating = new RepeatingService({ repeating: repo, transactions: txRepo, accounts: accountsRepo, categories: categoriesRepo });
  const home = await categories.create({ name: "Home", kind: "expense" });
  const rentInput = { type: "expense", name: "Rent", amount: 15_000_00, accountId: bank.id, categoryId: home.id, unit: "month", every: 1, start: "2026-12-31" };
  const balance = async () => (await accounts.list()).find((a) => a.id === bank.id).balance;
  const dueOn = async (today) => (await repeating.comingUp(today)).items.map((i) => [i.due, i.more]);

  await fails(repeating.create({ ...rentInput, categoryId: salary.id }), ValidationError, "categoryId");
  await fails(repeating.create({ ...rentInput, name: "" }), ValidationError, "name");
  const rent = await repeating.create(rentInput);
  assert.equal(rent.nextDue, "2026-12-31", "the first date is still to pay");
  assert.deepEqual(await dueOn("2027-02-28"), [["2026-12-31", 2]]);

  // One name each, whatever the case; the same name is fine for another type
  await fails(repeating.create({ ...rentInput, name: " RENT " }), ValidationError, "name");
  await repeating.update(rent.id, rentInput, false);
  const got = await repeating.create({ ...rentInput, type: "income", categoryId: salary.id });
  assert.deepEqual((await repeating.listWithDue()).map((i) => i.due), ["2026-12-31", "2026-12-31"]);
  await repeating.delete(got.id);

  // Paid: the transaction lands with its date; Undo takes it back
  const before = await balance();
  const count = async () => (await txs.list()).length;
  const had = await count();
  const paid = await repeating.pay(rent.id, "2026-12-31", { date: "2027-01-02" });
  assert.deepEqual([paid.transaction.note, paid.transaction.date, paid.transaction.repeatingId, paid.transaction.repeatingDue, paid.next], ["Rent", "2027-01-02", rent.id, "2026-12-31", "2027-01-31"]);
  assert.equal(await balance(), before - 15_000_00);
  assert.deepEqual(await dueOn("2027-01-31"), [["2027-01-31", 0]]);
  // A second tap on the same date writes nothing
  await fails(repeating.pay(rent.id, "2026-12-31", { date: "2027-01-02" }), ConflictError);
  // and the database itself holds one payment a date, whatever the code does
  await assert.rejects(repo.pay({ repeatingId: rent.id, repeatingDue: "2026-12-31" }, { type: "expense", amount: 1, accountId: bank.id, toAccountId: null, categoryId: home.id, date: day, note: null }));
  assert.equal(await count(), had + 1);
  // Its history, newest first: linked ones whatever their note, others by name from before it was tracked
  {
    const input = { type: "expense", amount: 1, accountId: bank.id, categoryId: home.id, date: "2026-12-01", note: "rent" };
    const add = async (over) => (await txRepo.create({ toAccountId: null, ...input, ...over })).id;
    const renamed = await add({ note: "changed", repeatingId: rent.id, repeatingDue: "2026-11-30" });
    const old = await add({ date: "2020-12-01", note: "  RENT " });
    const binned = await add({ date: "2026-12-02" });
    await txRepo.delete(binned);
    const others = [
      await add({ note: "Rent deposit" }),
      await add({ note: null }),
      await add({ date: "2026-12-31" }), // its date is open: not paid
      await add({ type: "income", categoryId: salary.id }),
    ];
    const ids = async (limit) => (await repeating.past(rent, limit)).map((t) => t.id);
    assert.deepEqual(await ids(9), [paid.transaction.id, renamed, old]);
    assert.deepEqual(await ids(2), [paid.transaction.id, renamed]);
    assert.deepEqual((await repeating.past({ ...rent, id: "none", name: "nothing" }, 9)), []);
    // SQLite's own lower() leaves É alone
    const cafe = await add({ note: "CAFÉ" });
    assert.deepEqual((await repeating.past({ ...rent, id: "none", name: "café" }, 9)).map((t) => t.id), [cafe]);
    await txRepo.apply({ remove: [renamed, old, binned, cafe, ...others], add: [] });
  }
  await repeating.undo(paid);
  assert.deepEqual([await balance(), await count(), (await repeating.get(rent.id)).nextDue], [before, had, "2026-12-31"]);

  // A different amount: for this once, or from now on; Undo restores the usual one
  const once = await repeating.pay(rent.id, "2026-12-31", { date: "2026-12-31", amount: 15_500_00, accountId: cash.id });
  assert.deepEqual([once.transaction.amount, once.transaction.accountId], [15_500_00, cash.id]);
  assert.deepEqual([(await repeating.get(rent.id)).amount, (await repeating.get(rent.id)).accountId], [15_000_00, bank.id]);
  await repeating.undo(once);
  const raised = await repeating.pay(rent.id, "2026-12-31", { date: "2026-12-31", amount: 15_500_00, keepAmount: true });
  assert.equal((await repeating.get(rent.id)).amount, 15_500_00);
  await repeating.undo(raised);
  assert.equal((await repeating.get(rent.id)).amount, 15_000_00);

  // A failed write leaves no half, and a deleted payment takes nothing
  await assert.rejects(repo.pay({ repeatingId: rent.id, repeatingDue: "2026-12-31" }, { ...raised.transaction, id: undefined, amount: 0 }, 1));
  await assert.rejects(repo.pay({ repeatingId: "gone", repeatingDue: "2026-12-31" }, { type: "expense", amount: 1, accountId: bank.id, toAccountId: null, categoryId: home.id, date: day, note: null }));
  assert.deepEqual([(await repeating.get(rent.id)).amount, await count(), await dueOn("2026-12-31")], [15_000_00, had, [["2026-12-31", 0]]]);

  // Skip records nothing
  const skipped = await repeating.skip(rent.id, "2026-12-31");
  assert.deepEqual([skipped.transaction, await count(), (await repeating.get(rent.id)).nextDue], [null, had, "2027-01-31"]);
  await repeating.undo(skipped);

  // Added by hand: linked when saved, and paid until that entry is deleted; Undo of the delete pays it again
  const byHand = await txs.create({ type: "expense", amount: 15_000_00, accountId: bank.id, categoryId: home.id, date: "2026-12-30", note: "rent" });
  assert.deepEqual(await dueOn("2027-01-31"), [["2027-01-31", 0]]);
  const january = await repeating.pay(rent.id, "2027-01-31", { date: "2027-01-31" });
  assert.equal(january.next, "2027-02-28");
  await repeating.undo(january);
  assert.deepEqual([byHand.repeatingId, byHand.repeatingDue], [rent.id, "2026-12-31"]);
  const removed = await txs.delete(byHand.id);
  assert.deepEqual(await dueOn("2027-01-31"), [["2026-12-31", 1]], "due again");
  await txs.restore(removed);
  assert.deepEqual(await dueOn("2027-01-31"), [["2027-01-31", 0]], "paid again");

  // Once linked, no edit undoes it: not the entry's name, amount or day, nor the payment's name or price
  const plain = { type: "expense", amount: 15_000_00, accountId: bank.id, categoryId: home.id, date: "2026-12-30", note: "Rent" };
  await txs.update(byHand.id, { ...plain, amount: 99_000_00, note: "Flat", date: "2026-11-02" });
  await repeating.update(rent.id, { ...rentInput, name: "House rent", amount: 40_000_00 }, false);
  assert.deepEqual(await dueOn("2027-01-31"), [["2027-01-31", 0]]);
  await repeating.update(rent.id, rentInput, false);
  // ... until the person says it isn't one, or it becomes another type
  await txs.update(byHand.id, plain, null);
  assert.deepEqual(await dueOn("2026-12-31"), [["2026-12-31", 0]]);
  await txs.update(byHand.id, plain, { repeatingId: rent.id, repeatingDue: "2026-12-31" });
  assert.deepEqual(await dueOn("2026-12-31"), []);
  assert.equal((await txs.update(byHand.id, { ...plain, type: "income", categoryId: salary.id })).repeatingDue, null);
  await txs.delete(byHand.id);

  // Another plan's price: not linked unasked, but Paid finds it; one tap links it, Undo only unlinks
  const pro = await txs.create({ ...plain, amount: 30_000_00 });
  assert.equal(pro.repeatingId, null);
  assert.deepEqual(await dueOn("2026-12-31"), [["2026-12-31", 0]]);
  assert.equal((await repeating.lookalike(rent, "2026-12-31", "2026-12-31")).id, pro.id);
  const same = await repeating.payWith(rent.id, "2026-12-31", pro.id);
  assert.deepEqual([same.added, same.next, await count()], [false, "2027-01-31", had + 1]);
  await fails(repeating.payWith(rent.id, "2026-12-31", pro.id), ConflictError);
  await repeating.undo(same);
  assert.deepEqual([(await txs.get(pro.id)).repeatingId, await dueOn("2026-12-31")], [null, [["2026-12-31", 0]]]);
  // Chosen in the add sheet: linked whatever it cost, and the new price kept for later
  await txs.update(pro.id, { ...plain, amount: 30_000_00 }, { repeatingId: rent.id, repeatingDue: "2026-12-31" });
  await repeating.setAmount(rent.id, 30_000_00);
  assert.deepEqual([(await repeating.comingUp("2027-01-31")).items[0].due, (await repeating.comingUp("2027-01-31")).toPay], ["2027-01-31", 60_000_00]);
  await repeating.setAmount(rent.id, 15_000_00);
  // A second one that month is a plain expense, and so is one the person turned off
  const second = await txs.create(plain);
  assert.equal(second.repeatingId, null);
  await fails(txs.create(plain, { repeatingId: rent.id, repeatingDue: "2026-12-31" }), ConflictError);
  await txs.deleteAll([second.id, pro.id]);
  const notRent = await txs.create(plain, null);
  assert.equal(notRent.repeatingId, null);
  await txs.delete(notRent.id);
  // Weeks late: December's, not January's. Two saved together take a date each
  const [first, next] = await txs.createAll([{ ...plain, date: "2027-01-26" }, { ...plain, date: "2027-01-27" }]);
  assert.deepEqual([first.repeatingDue, next.repeatingDue], ["2026-12-31", "2027-01-31"]);
  await txs.deleteAll([first.id, next.id]);
  // Undo of a delete when the payment, or the date, is gone by then: back as a plain expense
  const gym0 = await repeating.create({ ...rentInput, name: "Gym0" });
  const orphan = await txs.delete((await repeating.pay(gym0.id, "2026-12-31", { date: day })).transaction.id);
  const again = await repeating.pay(gym0.id, "2026-12-31", { date: day });
  assert.equal((await txs.restore(orphan)).repeatingId, null, "paid again meanwhile");
  await txs.delete(orphan.id);
  await repeating.delete(gym0.id);
  assert.equal((await txs.restore(orphan)).repeatingId, null, "payment deleted meanwhile");
  await txs.deleteAll([orphan.id, again.transaction.id]);
  // Adding a payment picks up what was already added by hand, at the usual price
  const past = await txs.createAll(["2026-10-05", "2026-11-06"].map((date) => ({ ...plain, date, note: "Milk", amount: 500_00 })));
  const milk = await repeating.create({ ...rentInput, name: "Milk", amount: 500_00, start: "2026-10-05" });
  assert.equal((await repeating.listWithDue()).find((i) => i.payment.id === milk.id).due, "2026-12-05");
  await repeating.delete(milk.id);
  assert.equal((await txs.get(past[0].id)).repeatingDue, null);
  await txs.deleteAll(past.map((t) => t.id));

  // Deleting a recorded payment and undoing that keeps its link
  const linked = await repeating.pay(rent.id, "2026-12-31", { date: "2026-12-31" });
  await txs.restore(await txs.delete(linked.transaction.id));
  assert.equal((await txs.get(linked.transaction.id)).repeatingId, rent.id);
  // and so does editing it
  await txs.update(linked.transaction.id, { type: "expense", amount: 1_00, accountId: bank.id, categoryId: home.id, date: day });
  assert.equal((await txs.get(linked.transaction.id)).repeatingId, rent.id);

  // Pause leaves the list; resuming starts from today
  await repeating.setPaused(rent.id, true, "2027-01-10");
  assert.deepEqual(await dueOn("2027-04-10"), []);
  const pausedRent = await repeating.get(rent.id);
  assert.equal((await repeating.setPaused(rent.id, false, "2027-04-10")).nextDue, "2027-04-30");
  await repeating.undoPaused(pausedRent);
  assert.deepEqual([(await repeating.get(rent.id)).nextDue, (await repeating.get(rent.id)).pausedAt !== null], [pausedRent.nextDue, true], "Undo of Resume: paused, with its late dates");
  await repeating.setPaused(rent.id, false, "2027-04-10");

  // Edit: the name keeps the dates; a new rhythm starts on its first date
  assert.equal((await repeating.update(rent.id, { ...rentInput, name: "House rent" }, false)).nextDue, "2027-04-30");
  assert.equal((await repeating.update(rent.id, { ...rentInput, unit: "week", start: "2027-05-03" }, true)).nextDue, "2027-05-03");
  // Back to the date it was first counted from is a change too
  await repeating.skip(rent.id, "2027-05-03");
  assert.equal((await repeating.update(rent.id, { ...rentInput, unit: "week", start: "2027-05-03" }, true)).nextDue, "2027-05-03");

  // In use: its account and category can't be deleted or change kind; a merge moves it
  const spare = await accounts.create({ name: "Spare", type: "bank" });
  const move = await repeating.create({ type: "transfer", name: "Card bill", amount: 100, accountId: bank.id, toAccountId: spare.id, unit: "month", every: 1, start: "2027-05-05" });
  assert.equal(await accounts.canDelete(spare.id), false);
  await fails(accounts.delete(spare.id), ConflictError);
  const streaming = await categories.create({ name: "Streaming", kind: "expense" });
  const netflixInput = { ...rentInput, name: "Netflix", amount: 649_00, categoryId: streaming.id, start: "2026-12-05" };
  const added = await repeating.createPaid(netflixInput, true);
  assert.deepEqual([added.transaction.date, added.transaction.repeatingId, added.transaction.repeatingDue], ["2026-12-05", added.payment.id, "2026-12-05"]);
  assert.equal((await repeating.listWithDue()).find((i) => i.payment.id === added.payment.id).due, "2027-01-05");
  // Asking for a date that is already paid is refused, not ignored
  await fails(repeating.update(added.payment.id, netflixInput, true), ValidationError, "start");
  await repeating.delete(added.payment.id, [added.transaction.id]); // Undo
  await fails(txs.get(added.transaction.id), NotFoundError);
  const { payment: netflix, transaction: none } = await repeating.createPaid(netflixInput, false);
  assert.equal(none, null);
  // The caller saves the first payment itself, linked; until then it is simply due
  assert.equal((await repeating.listWithDue()).find((i) => i.payment.id === netflix.id).due, "2026-12-05");
  await txs.createAll([{ ...plain, amount: 649_00, date: "2026-12-05", note: "Netflix" }], [{ repeatingId: netflix.id, repeatingDue: "2026-12-05" }]);
  assert.equal(await categories.canDelete(streaming.id), false);
  await fails(categories.delete(streaming.id), ConflictError);
  await fails(categories.update(streaming.id, { name: "Streaming", kind: "income" }), ConflictError);
  await categories.merge(streaming.id, home.id);
  assert.equal((await repeating.get(netflix.id)).categoryId, home.id);

  // An archived account can't take a payment, but another one can
  await accounts.setArchived(spare.id, true);
  await fails(repeating.pay(move.id, "2027-05-05", { date: "2027-05-05" }), ValidationError, "toAccountId");
  await accounts.setArchived(bank.id, true);
  await fails(repeating.pay(netflix.id, "2027-01-05", { date: day }), ValidationError, "accountId");
  await repeating.undo(await repeating.pay(netflix.id, "2027-01-05", { date: day, accountId: cash.id }));
  await accounts.setArchived(bank.id, false);

  // A new payment starts on the date chosen: an entry just before it was for something earlier
  {
    const early = await txs.create({ type: "expense", amount: 500_00, accountId: cash.id, categoryId: home.id, date: "2027-06-28", note: "Maid" });
    const maid = await repeating.create({ type: "expense", name: "Maid", amount: 500_00, accountId: cash.id, categoryId: home.id, unit: "month", every: 1, start: "2027-07-01" });
    assert.equal((await repeating.listWithDue()).find((x) => x.payment.id === maid.id).due, "2027-07-01");
    await repeating.delete(maid.id, [early.id]);
  }

  // Suggestions: what looks monthly, tracked from its last payment on, all or none
  const monthly = [];
  for (const [note, categoryId] of [["Gym", home.id], ["Spotify", home.id]])
    for (const date of ["2027-01-10", "2027-02-10", "2027-03-10"])
      monthly.push(await txs.create({ type: "expense", amount: note === "Gym" ? 900_00 : 119_00, accountId: bank.id, categoryId, date, note }));
  const offered = async (ignored = []) => (await repeating.suggestions("2027-03-20", ignored)).suggestions;
  assert.deepEqual((await offered()).map((s) => s.name), ["Gym", "Spotify"]);
  assert.deepEqual((await offered(["gym"])).map((s) => s.name), ["Spotify"]);
  assert.equal((await repeating.suggestions("2027-03-20", [])).nothingTracked, false);
  const countPayments = async () => (await repeating.list()).length;
  const tracked = await countPayments();
  await assert.rejects(repeating.track([...(await offered()), { ...(await offered())[0], name: "Gone", accountId: "nowhere" }]));
  assert.equal(await countPayments(), tracked, "one bad: none added");
  const [gym] = await repeating.track((await offered()).slice(0, 1));
  assert.deepEqual([gym.nextDue, gym.unit, gym.every], ["2027-04-10", "month", 1]);
  assert.deepEqual((await offered()).map((s) => s.name), ["Spotify"], "tracked: no longer offered");
  await accounts.setArchived(bank.id, true);
  assert.deepEqual(await offered(), [], "an archived account can't be tracked");
  await accounts.setArchived(bank.id, false);
  // Catching up: tracked ones and detected ones that fell due in the gap
  const gap = async (ignored = []) => (await repeating.fellDue("2027-04-05", "2027-04-20", "2027-04-21", ignored)).map((d) => [d.name, d.due]);
  const spotifyDue = (await gap()).find(([name]) => name === "Spotify");
  assert.ok(spotifyDue, "detected, not tracked");
  assert.deepEqual((await gap()).filter(([name]) => name === "Gym"), [["Gym", "2027-04-10"]], "tracked: once, not detected as well");
  assert.deepEqual((await gap(["spotify"])).map(([name]) => name), ["Netflix", "Gym"], "refused: left out; the tracked Netflix stays");
  await repeating.setPaused(gym.id, true, "2027-04-01");
  assert.equal((await gap()).some(([name]) => name === "Gym"), false, "paused: neither tracked nor detected");
  await repeating.setPaused(gym.id, false, "2027-04-01");
  const [caught] = await txs.createAll([{ type: "expense", amount: 900_00, accountId: bank.id, categoryId: home.id, date: "2027-04-10", note: "Gym" }], [{ repeatingId: gym.id, repeatingDue: "2027-04-10" }]);
  assert.equal((await gap()).some(([name]) => name === "Gym"), false);
  assert.equal((await repeating.listWithDue()).find((i) => i.payment.id === gym.id).due, "2027-05-10");
  await txs.deleteAll([caught.id]);
  await repeating.delete(gym.id);
  await txs.deleteAll(monthly.map((t) => t.id));

  // Delete keeps what was paid, without the link
  await repeating.delete(rent.id);
  assert.equal((await txs.get(linked.transaction.id)).repeatingId, null);
  await fails(repeating.get(rent.id), NotFoundError);
  await repeating.delete(move.id);
  await repeating.delete(netflix.id);
  await txs.deleteAll([linked.transaction.id]);
  await txs.deleteAll((await txs.list()).filter((t) => t.note === "Netflix").map((t) => t.id));
  assert.deepEqual(await repeating.comingUp(day), { items: [], toPay: 0, late: 0 });
}

// --- Budgets
const budgets = new BudgetService({ budgets: new SQLiteBudgetRepository(ds), categories: categoriesRepo });
const transport = (await categories.list({ kind: "expense" })).find((c) => c.name === "Transport");
await budgets.set(null, 30_000_00);
await budgets.set(null, 25_000_00);
await budgets.set(transport.id, 3_000_00);
assert.deepEqual([...(await budgets.byCategory())].sort(), [[null, 25_000_00], [transport.id, 3_000_00]].sort());
await fails(budgets.set(salary.id, 100), ValidationError); // income category
await fails(budgets.set(null, 0), ValidationError, "amount");
await fails(budgets.set(null, 99.5), ValidationError, "amount");
await budgets.set(transport.id, null);
await budgets.set(null, null);
assert.equal((await budgets.byCategory()).size, 0);

// --- Audit fixes: no future-dated transactions; a category with a budget keeps its kind
await fails(txs.create({ type: "expense", amount: 100, accountId: cash.id, categoryId: food.id, date: "2099-01-01" }), ValidationError, "date");
{
  const gym = await categories.create({ name: "Gym fees", kind: "expense", colorIndex: 0 });
  await budgets.set(gym.id, 1_000_00);
  await fails(categories.update(gym.id, { name: "Gym fees", kind: "income", colorIndex: 0 }), ConflictError);
  await budgets.set(gym.id, null);
  assert.equal((await categories.update(gym.id, { name: "Gym fees", kind: "income", colorIndex: 0 })).kind, "income");
}

// --- Undo of "take from unrecorded" after Unrecorded was deleted: no row points at a missing category
{
  const snacks = await categories.create({ name: "Snacks", kind: "expense", colorIndex: 0 });
  const [one] = await txs.recordUnrecorded([{ accountId: cash.id, amount: 50_00 }], "2027-03-01", "2027-03-01", 1);
  const taken = await txs.takeFromUnrecorded([one.id], { ...shirt, categoryId: snacks.id, amount: 50_00, date: "2027-03-01" });
  await categoriesRepo.delete(UNRECORDED_ID);
  await txs.undoTake(taken);
  assert.deepEqual(ds.client.prepare("PRAGMA foreign_key_check").all(), [], "no dangling category");
  const back = (await txs.unrecorded()).filter((x) => x.date === "2027-03-01");
  assert.deepEqual(back.map((x) => x.amount), [50_00]);
  assert.ok(await categories.get(UNRECORDED_ID), "Unrecorded is back");
  await txs.deleteAll(back.map((x) => x.id));
}

// --- Nothing can be merged into Unrecorded
{
  const odd = await categories.create({ name: "Odd things", kind: "expense", colorIndex: 0 });
  await fails(categories.merge(odd.id, UNRECORDED_ID), ValidationError);
  assert.ok(await categories.get(odd.id), "source untouched");
}

// --- Merge warning names the budget that goes
{
  const { mergeBudgetWarning } = await import("@/features/categories/merge-warning");
  const show = (m) => `₹${m / 100}`;
  assert.equal(mergeBudgetWarning({ name: "Food", budget: 8000_00 }, { name: "Groceries", budget: 3000_00 }, show), " Food's ₹8000 budget will be removed. Groceries keeps its own budget.");
  assert.equal(mergeBudgetWarning({ name: "Food", budget: 8000_00 }, { name: "Groceries" }, show), " Food's ₹8000 budget will be removed. Groceries has no budget.");
  assert.equal(mergeBudgetWarning({ name: "Food" }, { name: "Groceries", budget: 1 }, show), "");
  const { mergeMessage } = await import("@/features/categories/merge-warning");
  assert.equal(
    mergeMessage({ name: "Gym", budget: 500_00, usage: { transactions: 3, repeating: 1 } }, { name: "Health" }, show),
    "3 transactions and 1 repeating payment move to Health, and Gym is removed. Gym's ₹500 budget will be removed. Health has no budget. This can't be undone.",
  );
  assert.equal(mergeMessage({ name: "Gym", usage: { transactions: 1, repeating: 0 } }, { name: "Health" }, show), "1 transaction moves to Health, and Gym is removed. This can't be undone.");
  assert.equal(mergeMessage({ name: "Gym", usage: { transactions: 0, repeating: 0 } }, { name: "Health" }, show), "Nothing to move to Health, and Gym is removed. This can't be undone.");
}

// N2: paying a repeating payment whose account was archived says which one, so the screen can offer to unarchive it
{
  const { RepeatingService } = await import("@/application/repeating.service");
  const { ArchivedError } = await import("@/application/errors");
  const repeatingSvc = new RepeatingService({ repeating: new SQLiteRepeatingRepository(ds), transactions: new SQLiteTransactionRepository(ds), accounts: accountsRepo, categories: categoriesRepo });
  const old = await accounts.create({ name: "Old bank", type: "bank", openingBalance: 0 });
  const bills = await categories.create({ name: "Phone bill", kind: "expense", colorIndex: 2 });
  const phone = await repeatingSvc.create({ type: "expense", name: "Phone", amount: 299_00, accountId: old.id, categoryId: bills.id, unit: "month", every: 1, start: "2026-12-01" });
  await accounts.setArchived(old.id, true);
  await assert.rejects(repeatingSvc.pay(phone.id, "2026-12-01", { date: "2026-12-01" }), (e) => e instanceof ArchivedError && e.item.kind === "account" && e.item.id === old.id && e.fields.accountId === "Old bank is archived.");
  await accounts.setArchived(old.id, false);
  const paid = await repeatingSvc.pay(phone.id, "2026-12-01", { date: "2026-12-01" });
  assert.equal(paid.transaction.accountId, old.id, "after unarchiving, it pays");
  await categories.setArchived(bills.id, true);
  await assert.rejects(repeatingSvc.pay(phone.id, "2027-01-01", { date: "2027-01-01" }), (e) => e instanceof ArchivedError && e.item.kind === "category");
  await categories.setArchived(bills.id, false);
}

console.log("check-services: ok");
