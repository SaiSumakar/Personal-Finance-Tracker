// Run: npm run check. A December worked out by hand; the summaries must agree to the paisa.
import assert from "node:assert/strict";

const s = await import("@/domain/summary");

const e = (date, amount, categoryId) => ({ type: "expense", amount, categoryId, date });
const i = (date, amount, categoryId) => ({ type: "income", amount, categoryId, date });
const t = (date, amount) => ({ type: "transfer", amount, categoryId: null, date });

const november = [e("2026-11-03", 400_00, "food"), e("2026-11-10", 1_200_00, "shopping"), e("2026-11-20", 900_00, "food")];
const december = [
  i("2026-12-01", 62_000_00, "salary"),
  e("2026-12-01", 15_000_00, "rent"),
  e("2026-12-03", 420_50, "food"),
  e("2026-12-05", 1_250_00, "transport"),
  t("2026-12-06", 5_000_00), // moving money is not spending
  e("2026-12-10", 799_00, "food"),
  e("2026-12-17", 2_310_00, "shopping"),
  e("2026-12-31", 999_00, "bills"),
];

// Hand totals for December: expenses 15000 + 420.50 + 1250 + 799 + 2310 + 999 = 20,778.50
assert.deepEqual(s.totals(december), { income: 62_000_00, expense: 20_778_50 });

assert.deepEqual(s.spendingByCategory(december), [
  { categoryId: "rent", amount: 15_000_00 },
  { categoryId: "shopping", amount: 2_310_00 },
  { categoryId: "transport", amount: 1_250_00 },
  { categoryId: "food", amount: 1_219_50 },
  { categoryId: "bills", amount: 999_00 },
]);
const slices = s.topSlices(s.spendingByCategory(december), 3);
assert.deepEqual(slices.at(-1), { categoryId: null, amount: 1_250_00 + 1_219_50 + 999_00, count: 3 });
assert.equal(slices.reduce((a, b) => a + b.amount, 0), 20_778_50, "slices add up to the total");

assert.equal(s.expenseByDay(december).get("2026-12-01"), 15_000_00);
assert.equal(s.expenseByDay(december).has("2026-12-06"), false);

// Pace on 17 Dec, calendar month: Dec 1-17 = 15000 + 420.50 + 1250 + 799 + 2310 = 19,779.50;
// Nov 1-17 = 400 + 1200 = 1,600 (the 20th is past the same point)
assert.deepEqual(s.pace([...november, ...december], "2026-12-17", 1), { spent: 19_779_50, spentToday: 2_310_00, spentOnBills: 0, spentTodayOnBills: 0, previous: 1_600_00 });
assert.deepEqual(s.paceWindow("2026-12-17", 1), { start: "2026-11-01", end: "2026-12-18" });
// Salary cycle from the 25th: on 17 Dec the cycle is 25 Nov - 24 Dec
assert.deepEqual(s.pace([...november, ...december], "2026-12-17", 25).spent, 19_779_50);
// On 31 Dec the previous cycle is shorter (30 days): it is cut at its own end
assert.equal(s.pace([...november, ...december], "2026-12-31", 1).previous, 2_500_00);

// Budget ₹30,000 on 17 Dec: 15 days left (17-31), 10,220.50 left → ₹681.36/day, floor to paise
const status = s.budgetStatus(30_000_00, { spent: 19_779_50, spentToday: 0 }, "2026-12-17", 1, []);
assert.equal(status.daysLeft, 15);
assert.equal(status.left, 10_220_50);
assert.equal(status.safeToday, 68_136);
// ₹1,000 a day: what is spent today comes off today, not off the whole month
const safe = (spentToday, day = "2026-11-01", before = 0) => s.budgetStatus(30_000_00, { spent: before + spentToday, spentToday }, day, 1, []).safeToday;
assert.deepEqual([safe(0), safe(400_00), safe(1_000_00), safe(5_000_00)], [1_000_00, 600_00, 0, 0]);
assert.equal(safe(500_00, "2026-11-30", 29_000_00), 500_00, "last day: all that is left");
assert.equal(status.paceShare, 17 / 31, "17 of 31 days used by the end of the 17th");
// Expected by end of 17 Dec: 30000 × 17/31 = 16,451.61 → spent 19,779.50 is ahead of pace
assert.equal(status.state, "fast");
assert.equal(s.budgetStatus(30_000_00, { spent: 10_000_00, spentToday: 0 }, "2026-12-17", 1, []).state, "ok");
const over = s.budgetStatus(15_000_00, { spent: 19_779_50, spentToday: 0 }, "2026-12-17", 1, []);
assert.equal(over.state, "over");
assert.equal(over.safeToday, 0);
assert.equal(over.left, -4_779_50);
assert.equal(s.budgetStatus(30_000_00, { spent: 0, spentToday: 0 }, "2026-12-31", 1, []).daysLeft, 1, "last day still counts");

// Bills still due are set aside: 10,220.50 left less 9,000 over 15 days
const withBills = (bills) => s.budgetStatus(30_000_00, { spent: 19_779_50, spentToday: 0 }, "2026-12-17", 1, [{ due: "2026-12-20", amount: bills }]);
assert.deepEqual([withBills(9_000_00).safeToday, withBills(9_000_00).state, withBills(9_000_00).left], [81_36, "fast", 10_220_50]);
assert.deepEqual([withBills(11_000_00).safeToday, withBills(11_000_00).state], [0, "bills"]);

// Paying rent that was set aside changes neither safe today nor the pace verdict (5 Dec, ₹800 of other spending)
const unpaid = s.budgetStatus(30_000_00, { spent: 800_00, spentToday: 0 }, "2026-12-05", 1, [{ due: "2026-12-05", amount: 15_000_00 }]);
const paid = s.budgetStatus(30_000_00, { spent: 15_800_00, spentToday: 0, spentOnBills: 15_000_00 }, "2026-12-05", 1, []);
assert.deepEqual([unpaid.safeToday, unpaid.state], [paid.safeToday, paid.state]);
assert.equal(paid.state, "ok");

// Paying a set-aside bill today leaves today's share as it was (it used to read ₹0 on every bill day)
const billDay = (paidToday) => s.budgetStatus(30_000_00, paidToday ? { spent: 15_000_00, spentToday: 10_000_00, spentOnBills: 10_000_00, spentTodayOnBills: 10_000_00 } : { spent: 5_000_00, spentToday: 0 }, "2026-12-10", 1, paidToday ? [] : [{ due: "2026-12-10", amount: 10_000_00 }]);
assert.deepEqual([billDay(false).safeToday, billDay(true).safeToday, billDay(true).spentToday], [68_181, 68_181, 0]);
const lunchToo = s.budgetStatus(30_000_00, { spent: 15_300_00, spentToday: 10_300_00, spentOnBills: 10_000_00, spentTodayOnBills: 10_000_00 }, "2026-12-10", 1, []);
assert.equal(lunchToo.safeToday, 68_181 - 300_00, "everyday spending today still comes off");
// Late bills: one due earlier this month still comes out of it; October's and November's don't (shown apart instead)
const late = s.budgetStatus(30_000_00, { spent: 0, spentToday: 0 }, "2026-12-22", 1, ["2026-10-01", "2026-11-01", "2026-12-01"].flatMap((due) => [{ due, amount: 15_000_00 }, { due, amount: 649_00 }]));
assert.deepEqual([late.billsDue, late.lateBefore, late.state], [15_649_00, 31_298_00, "ok"]);
assert.equal(late.safeToday, Math.floor((30_000_00 - 15_649_00) / 10), "only this month's bills are set aside");
// A cycle from the 25th: a bill due 24 Dec belongs to the cycle before 25 Dec
assert.deepEqual(["billsDue", "lateBefore"].map((k) => s.budgetStatus(30_000_00, { spent: 0, spentToday: 0 }, "2026-12-26", 25, [{ due: "2026-12-24", amount: 1 }, { due: "2026-12-25", amount: 2 }])[k]), [2, 1]);
const tx = (amount, date, repeatingId = null) => ({ type: "expense", amount, categoryId: "c", date, repeatingId });
assert.deepEqual(s.pace([tx(10_000_00, "2026-12-10", "rent"), tx(300_00, "2026-12-10"), tx(500_00, "2026-12-09", "net")], "2026-12-10", 1).spentTodayOnBills, 10_000_00);
assert.equal(s.budgetStatus(30_000_00, { spent: 19_800_00, spentToday: 0, spentOnBills: 15_000_00 }, "2026-12-05", 1, []).state, "fast", "₹4,800 in 5 days is ahead");
assert.equal(s.pace([{ type: "expense", amount: 100, categoryId: "rent", date: "2026-12-02", repeatingId: "r" }, { type: "expense", amount: 5, categoryId: "food", date: "2026-12-02" }], "2026-12-05", 1).spentOnBills, 100);

// Changes against an earlier stretch: "Other" takes every category the named slices leave out
const december3 = s.topSlices(s.spendingByCategory(december), 3); // rent, shopping, Other
assert.deepEqual(s.withBefore(december3, s.spendingByCategory(november)).map((x) => [x.categoryId, x.before]), [
  ["rent", 0],
  ["shopping", 1_200_00],
  [null, 1_300_00],
]);
assert.deepEqual(s.withBefore([{ categoryId: "food", amount: 1 }], []), [{ categoryId: "food", amount: 1, before: 0 }]);

// A category over its budget keeps its own slice instead of hiding in "Other"
const rows = s.spendingByCategory(december); // rent, shopping, transport, food, bills
assert.deepEqual(s.topSlices(rows, 3, new Map([["bills", 500_00], ["food", 5_000_00]])).map((x) => x.categoryId), ["rent", "shopping", "bills", null]);
assert.deepEqual(s.topSlices(rows, 3, new Map([["food", 1_000_00], ["bills", 100_00], ["transport", 100_00]])).map((x) => x.categoryId), ["rent", "shopping", "transport", "food", "bills"], "all of them over: no empty Other");

// The rolled-up rest says how many categories it holds
assert.deepEqual(s.topSlices(rows, 3).at(-1), { categoryId: null, amount: 1_250_00 + 1_219_50 + 999_00, count: 3 });
assert.equal(s.topSlices(rows, 3, new Map([["bills", 500_00], ["food", 5_000_00]])).at(-1).count, 2, "an over-budget category isn't counted in the rest");

// Compared with the period before: ₹0 by this point still compares; no spending at all doesn't
assert.equal(s.spendChange(829_00, 0, 2_150_00), 829_00, "last week spent nothing by Tuesday but ₹2,150 in all");
assert.equal(s.spendChange(829_00, 0, 0), null, "nothing earlier to compare with");
assert.equal(s.spendChange(500_00, 800_00, 2_000_00), -300_00);

// Chart maximum: a round number at or above the data
assert.deepEqual([0, 100, 101, 18_768_00, 20_000_00, 50_001_00].map(s.axisTop), [100, 100, 200, 20_000_00, 20_000_00, 100_000_00]);

console.log("check-summary: ok");
