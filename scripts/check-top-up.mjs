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

// Amounts, in rupees; newest first. Never less than what is short (issue 7)
const amounts = (short, ...past) => t.topUpAmounts(past.map((r) => ({ toAccountId: "w", amount: r * 100 })), "w", short * 100).map((p) => p / 100);
assert.deepEqual(amounts(3000), [3000, 5000, 10000], "₹2,000 in cash, ₹5,000 spent: from ₹3,000 up");
assert.deepEqual(amounts(2730), [3000, 5000, 10000], "rounded up on the leading digit");
assert.deepEqual(amounts(320), [400, 500, 1000]);
assert.deepEqual(amounts(70), [100, 200, 500], "at least ₹100");
assert.deepEqual(amounts(0.5), [100, 200, 500], "paise short");
assert.deepEqual(amounts(9500), [10000, 20000, 50000]);
assert.deepEqual(amounts(100), [100, 200, 500], "exactly round");
assert.deepEqual(amounts(3000, 3500), [3000, 3500, 5000], "one of their own comes before larger round ones");
assert.deepEqual(amounts(3000, 1000, 2000), [3000, 5000, 10000], "their own amounts that don't cover it are left out");
assert.deepEqual(amounts(320, 500, 2000, 2000), [400, 500, 2000], "most used first");
assert.deepEqual(amounts(320, 400), [400, 500, 1000], "own one already offered");
assert.deepEqual(t.topUpAmounts([{ toAccountId: "other", amount: 700_00 }], "w", 320_00), [400_00, 500_00, 1000_00], "another account's don't count");
for (const short of [1, 99_99, 100_01, 1234_56, 5000_00, 99_999_00]) {
  const offered = t.topUpAmounts([], "w", short);
  assert.equal(offered.length, 3);
  assert.ok(offered.every((a) => a >= short) && offered.every((a, i) => i === 0 || a > offered[i - 1]), `${short}: ${offered}`);
}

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
