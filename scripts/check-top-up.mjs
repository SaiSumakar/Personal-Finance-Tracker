// Run: npm run check. Accounts below zero, and guessing the top-up that was missed.
import assert from "node:assert/strict";

const t = await import("@/domain/top-up");

const wallet = { type: "wallet", openingBalance: 0, balance: 200_00 };
assert.equal(t.shortBy(wallet, 300_00), 100_00);
assert.equal(t.shortBy(wallet, 200_00), 0, "exactly enough");
assert.equal(t.shortBy({ ...wallet, balance: 0 }, 1), 1);
assert.equal(t.shortBy({ ...wallet, balance: -1 }, 300_00), 0, "already below: don't ask every time");
assert.equal(t.shortBy({ ...wallet, type: "card" }, 300_00), 0);
assert.equal(t.shortBy({ type: "bank", openingBalance: -5_000_00, balance: 0 }, 300_00), 0, "a loan");

assert.equal(t.isBelowZero({ ...wallet, balance: -1 }), true);
assert.equal(t.isBelowZero({ ...wallet, balance: 0 }), false);
assert.equal(t.isBelowZero({ type: "card", openingBalance: 0, balance: -1 }), false);
assert.equal(t.isBelowZero({ type: "bank", openingBalance: -5_000_00, balance: -4_000_00 }), false, "a loan");

// Have and owe: a card in debt and a loan are owed; a wallet below zero and a card in credit are not
const split = t.splitOwed([
  { ...wallet, balance: 500_00 },
  { ...wallet, balance: -100_00 },
  { type: "card", openingBalance: 0, balance: 50_00 },
  { type: "card", openingBalance: 0, balance: -300_00 },
  { type: "bank", openingBalance: -5_000_00, balance: -4_000_00 },
]);
assert.deepEqual([split.having.length, split.owing.length, split.have, split.owe], [3, 2, 450_00, 4_300_00]);
assert.equal(Object.is(t.splitOwed([wallet]).owe, 0), true, "nothing owed is 0, not -0");

// Amounts, in rupees; newest first
const amounts = (...past) => t.topUpAmounts(past.map((r) => ({ toAccountId: "w", amount: r * 100 })), "w").map((p) => p / 100);
assert.deepEqual(amounts(), [200, 1000, 2000], "first time: common ones");
assert.deepEqual(amounts(500), [500, 1000, 2000], "one of their own replaces one");
assert.deepEqual(amounts(5000), [200, 1000, 5000]);
assert.deepEqual(amounts(1000), [200, 1000, 2000], "already offered");
assert.deepEqual(amounts(1000, 900), [900, 1000, 2000], "their own 1000 stays; 900 takes the next nearest");
assert.deepEqual(amounts(1000, 500, 500, 1000, 500), [500, 1000, 2000], "two replace two");
assert.deepEqual(amounts(300, 400, 500), [300, 400, 500], "three replace all");
assert.deepEqual(amounts(50, 300, 300, 400, 400, 500, 500), [300, 400, 500], "many: the most used");
assert.deepEqual(amounts(50, 300, 400, 500), [50, 300, 400], "tie: the latest");
assert.deepEqual(t.topUpAmounts([{ toAccountId: "other", amount: 700_00 }], "w"), [200_00, 1000_00, 2000_00], "another account's don't count");

// Where it came from
const accounts = [{ id: "w", type: "wallet" }, { id: "cash", type: "cash" }, { id: "sbi", type: "bank" }, { id: "hdfc", type: "bank" }, { id: "icici", type: "card" }];
const paid = (accountId) => ({ type: "expense", accountId });
const move = (accountId, toAccountId = "w") => ({ accountId, toAccountId });
assert.equal(t.topUpSource([move("sbi"), move("hdfc"), move("hdfc")], [], accounts, "w"), "sbi", "the last one used");
assert.equal(t.topUpSource([move("icici"), move("hdfc")], [], accounts, "w"), "hdfc", "never a card");
assert.equal(t.topUpSource([move("gone")], [paid("hdfc"), paid("cash"), paid("cash")], accounts, "w"), "hdfc", "else the bank used most");
assert.equal(t.topUpSource([move("sbi", "cash")], [], accounts, "w"), "sbi", "nothing used: the first bank");
assert.equal(t.topUpSource([], [], accounts.filter((a) => a.type !== "bank"), "w"), null, "no bank: ask");
assert.equal(t.topUpSource([], [paid("hdfc")], accounts, "hdfc"), "sbi", "never itself");

// The balance check asks what is owed on cards, and on loans until they are paid off
const owing = (type, openingBalance, balance) => t.isOwing({ type, openingBalance, balance });
assert.deepEqual([owing("card", 0, 0), owing("bank", -500, -400), owing("bank", -500, 20), owing("bank", 0, -5)], [true, true, false, false]);

// A card in credit: ₹500 typed as credit matches a Trace balance of +₹500, not ₹1,000 missing
assert.deepEqual([t.realBalance(500_00, true, false), t.realBalance(500_00, true, true), t.realBalance(500_00, false, false)], [-500_00, 500_00, 500_00]);

console.log("check-top-up: ok");
