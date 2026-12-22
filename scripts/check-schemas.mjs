// Run: npm run check
import assert from "node:assert/strict";

const { transactionInputSchema: tx, accountInputSchema, categoryInputSchema, settingsUpdateSchema } = await import(
  "@/domain/schemas"
);

const expense = { type: "expense", amount: 42000, accountId: "cash", categoryId: "food", date: "2026-12-17" };

assert.deepEqual(tx.parse({ ...expense, note: "  Swiggy  " }), {
  ...expense,
  toAccountId: null,
  note: "Swiggy",
});
assert.equal(tx.parse({ ...expense, note: "   " }).note, null);

const transfer = tx.parse({ type: "transfer", amount: 500000, accountId: "bank", toAccountId: "cash", date: "2026-12-17" });
assert.equal(transfer.categoryId, null);
assert.equal(transfer.toAccountId, "cash");

const rejects = (input, why) => assert.equal(tx.safeParse(input).success, false, why);
rejects({ ...expense, amount: 0 }, "zero amount");
rejects({ ...expense, amount: -100 }, "negative amount");
rejects({ ...expense, amount: 12.5 }, "fractional paise");
rejects({ ...expense, amount: Number.NaN }, "NaN");
rejects({ ...expense, amount: "420" }, "amount as text");
rejects({ ...expense, categoryId: undefined }, "expense without category");
rejects({ ...expense, toAccountId: "bank" }, "expense with a destination");
rejects({ ...expense, date: "2026-12-17T10:00:00.000Z" }, "timestamp instead of a day");
rejects({ ...expense, date: "2026-02-30" }, "impossible day");
rejects({ ...expense, type: "refund" }, "unknown type");
rejects({ type: "transfer", amount: 100, accountId: "bank", toAccountId: "bank", date: "2026-12-17" }, "transfer to itself");
rejects(
  { type: "transfer", amount: 100, accountId: "bank", toAccountId: "cash", categoryId: "food", date: "2026-12-17" },
  "transfer with a category",
);

const sameAccount = tx.safeParse({ type: "transfer", amount: 100, accountId: "a", toAccountId: "a", date: "2026-12-17" });
assert.equal(sameAccount.error.issues[0].message, "Pick two different accounts.");

assert.deepEqual(accountInputSchema.parse({ name: " HDFC ", type: "bank" }), {
  name: "HDFC",
  type: "bank",
  openingBalance: 0,
  colorIndex: 0,
});
assert.equal(accountInputSchema.parse({ name: "Card", type: "card", openingBalance: -794000 }).openingBalance, -794000);
assert.equal(accountInputSchema.safeParse({ name: "", type: "bank" }).success, false);
assert.equal(accountInputSchema.safeParse({ name: "X", type: "crypto" }).success, false);

assert.equal(categoryInputSchema.safeParse({ name: "Food", kind: "expense", colorIndex: 8 }).success, false);
assert.equal(categoryInputSchema.safeParse({ name: "Food", kind: "transfer" }).success, false);

assert.deepEqual(settingsUpdateSchema.parse({ cycleStartDay: 25 }), { cycleStartDay: 25 });
assert.equal(settingsUpdateSchema.safeParse({ cycleStartDay: 31 }).success, false);

// A transaction can't be dated in the future
assert.equal(tx.safeParse({ type: "expense", amount: 100, accountId: "a", categoryId: "c", date: "2099-01-01" }).success, false);

console.log("check-schemas: ok");
