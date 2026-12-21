// Run: npm run check. When repeating payments fall due, and what counts as paid.
import assert from "node:assert/strict";

const r = await import("@/domain/repeating");
const { repeatingInputSchema } = await import("@/domain/schemas");

/** The next `count` dates after the first. */
const dates = (unit, every, start, count) => {
  const list = [];
  for (let day = start; list.length < count; ) list.push((day = r.nextAfter({ unit, every, start }, day)));
  return list;
};

// Dates are counted from the first one, so a short month never moves the later ones
assert.deepEqual(dates("month", 1, "2027-01-31", 3), ["2027-02-28", "2027-03-31", "2027-04-30"]);
assert.deepEqual(dates("month", 1, "2028-01-31", 2), ["2028-02-29", "2028-03-31"], "leap year");
assert.deepEqual(dates("year", 1, "2028-02-29", 4), ["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
assert.deepEqual(dates("month", 3, "2026-11-30", 2), ["2027-02-28", "2027-05-30"]);
assert.deepEqual(dates("day", 28, "2026-12-21", 3), ["2027-01-18", "2027-02-15", "2027-03-15"], "across a year end");
assert.deepEqual(dates("week", 2, "2026-12-21", 2), ["2027-01-04", "2027-01-18"]);

// The jump ahead lands where walking one date at a time does
for (const unit of ["day", "week", "month", "year"]) {
  for (const every of [1, 2, 5, 28]) {
    const repeat = { unit, every, start: "2024-01-31" };
    for (let day = "2024-01-31", i = 0; i < 40; i++) {
      const next = r.nextAfter(repeat, day);
      assert.ok(next > day, `${unit} ${every}: moves on`);
      assert.equal(r.nextFrom(repeat, next), next, `${unit} ${every}: a date is its own next`);
      assert.equal(r.nextFrom({ ...repeat, start: "2024-01-31" }, day), day);
      day = next;
    }
  }
}
assert.equal(r.nextFrom({ unit: "month", every: 1, start: "2026-12-21" }, "2026-01-01"), "2026-12-21", "never before the first");

const rent = {
  id: "rent", type: "expense", name: "Rent", amount: 15_000_00, accountId: "bank", toAccountId: null, categoryId: "home",
  unit: "month", every: 1, start: "2026-10-21", nextDue: "2026-12-21", pausedAt: null, createdAt: new Date(0), updatedAt: new Date(0),
};
const paid = (date, more = {}) => ({ type: "expense", amount: 15_000_00, note: "Rent", date, ...more });
const open = (payment, logged, until) => r.openDates(payment, logged, until);

// Late dates stay open, oldest first
assert.deepEqual(open(rent, [], "2027-02-21"), ["2026-12-21", "2027-01-21", "2027-02-21"]);
assert.deepEqual(open(rent, [], "2026-12-20"), [], "not yet");

// Logged by hand: up to 7 days early, or late until the next date's turn
const settles = (t) => !open(rent, [t], "2026-12-21").includes("2026-12-21");
assert.equal(settles(paid("2026-12-14")), true);
assert.equal(settles(paid("2026-12-13")), false, "too early: the last one, not this one");
assert.equal(settles(paid("2027-01-13")), true, "late");
assert.equal(settles(paid("2027-01-14")), false, "the next one's turn");
assert.deepEqual(open(rent, [paid("2027-01-14")], "2027-01-21"), ["2026-12-21"], "it settles January; December stays due");
assert.equal(settles(paid("2026-12-21", { note: "  RENT " })), true, "case and spaces don't matter");
assert.equal(settles(paid("2026-12-21", { note: "Rent deposit" })), false);
assert.equal(settles(paid("2026-12-21", { note: null })), false);
assert.equal(settles(paid("2026-12-21", { type: "income" })), false);
assert.equal(settles(paid("2026-12-21", { amount: 18_750_00 })), true, "25% more");
assert.equal(settles(paid("2026-12-21", { amount: 18_750_01 })), false);
assert.equal(settles(paid("2026-12-21", { amount: 500_00 })), false, "a small Rent can't hide the real one");

// Recorded with Paid: December's, paid late on 22 Jan, must not settle January too
const january = { ...rent, nextDue: "2027-01-21" };
assert.deepEqual(open(january, [paid("2027-01-22", { repeatingId: "rent" })], "2027-01-22"), ["2027-01-21"]);

// Daily and weekly: no room to be early by more than a third of the gap
const daily = { ...rent, unit: "day", start: "2026-12-21" };
assert.deepEqual(open(daily, [paid("2026-12-22")], "2026-12-23"), ["2026-12-21", "2026-12-23"]);
const weekly = { ...rent, unit: "week", start: "2026-12-21" };
assert.deepEqual(open(weekly, [paid("2026-12-26")], "2026-12-28"), ["2026-12-21"], "two days early counts for the 28th");
assert.deepEqual(open(weekly, [paid("2026-12-25")], "2026-12-28"), ["2026-12-28"], "three days early is the 21st, late");

// Pause: back without a backlog, and never on a date already settled
assert.equal(r.resumeFrom(rent, "2027-03-02"), "2027-03-21");
assert.equal(r.resumeFrom(rent, "2027-03-21"), "2027-03-21", "due the day it resumes");
assert.equal(r.resumeFrom(january, "2026-12-21"), "2027-01-21", "December was paid before the pause");

// Coming up: one row a payment, soonest first; the total counts every date and only expenses
const netflix = { ...rent, id: "netflix", name: "Netflix", amount: 649_00, start: "2026-10-05", nextDue: "2027-01-05" };
const salary = { ...rent, id: "salary", type: "income", name: "Salary", amount: 85_000_00, start: "2026-10-01", nextDue: "2027-01-01" };
const gym = { ...rent, id: "gym", name: "Gym", pausedAt: new Date(0) };
const insurance = { ...rent, id: "insurance", name: "Insurance", amount: 14_200_00, unit: "year", start: "2026-03-12", nextDue: "2027-03-12" };
const all = [insurance, netflix, gym, salary, rent];
const now = r.comingUp(all, [], "2026-12-21");
assert.deepEqual(now.items.map((i) => [i.payment.id, i.due, i.more]), [["rent", "2026-12-21", 0], ["salary", "2027-01-01", 0], ["netflix", "2027-01-05", 0]]);
assert.equal(now.toPay, 15_649_00);
const late = r.comingUp([rent], [], "2027-02-25");
assert.deepEqual([late.items[0].due, late.items[0].more, late.toPay], ["2026-12-21", 2, 60_000_00], "three late and one ahead");
assert.deepEqual(r.comingUp([rent], [paid("2026-12-20")], "2026-12-21").items.map((i) => i.due), [], "paid early by hand; the next is 31 days off");
assert.deepEqual(r.comingUp([], [], "2026-12-21"), { items: [], toPay: 0 });

// An average month: yearly and 28-day ones spread out; income and paused ones left out
assert.equal(r.monthlyCost([rent, netflix, salary, gym]), 15_649_00);
assert.equal(r.monthlyCost([{ ...insurance, amount: 12_000_00 }]), 1_000_00);
assert.equal(r.monthlyCost([{ ...rent, amount: 300_00, every: 3 }]), 100_00);
assert.equal(r.monthlyCost([{ ...rent, amount: 349_00, unit: "day", every: 28 }]), 379_38);

assert.equal(r.repeatLabel({ unit: "month", every: 1 }), "Every month");
assert.equal(r.repeatLabel({ unit: "day", every: 28 }), "Every 28 days");

assert.equal(r.repeatOn({ unit: "week", every: 1, start: "2026-12-21" }), "On Mondays");
assert.equal(r.repeatOn({ unit: "month", every: 1, start: "2026-12-21" }), "On the 21st");
assert.equal(r.repeatOn({ unit: "month", every: 1, start: "2026-12-31" }), "On the 31st, or the last day");
assert.equal(r.repeatOn({ unit: "year", every: 1, start: "2026-12-21" }), "On 21 December");
assert.equal(r.repeatOn({ unit: "day", every: 28, start: "2026-12-21" }), "");

// The next open date looks past ones logged by hand, however far off
assert.equal(r.firstOpen(rent, []), "2026-12-21");
assert.equal(r.firstOpen(rent, [paid("2026-12-20"), paid("2027-01-21")]), "2027-02-21");
assert.equal(r.firstOpen(insurance, []), "2027-03-12");

// Its history: linked ones whatever their note, others by name
assert.equal(r.belongsTo(rent, paid("2026-12-01", { note: "changed", repeatingId: "rent" })), true);
assert.equal(r.belongsTo(rent, paid("2026-12-01", { repeatingId: "other" })), false);
assert.equal(r.belongsTo(rent, paid("2020-12-01", { amount: 1 })), true);

// What a person can save
const input = { type: "expense", name: " Rent ", amount: 100, accountId: "a", categoryId: "c", unit: "month", every: 1, start: "2026-12-21" };
assert.deepEqual(repeatingInputSchema.parse(input), { ...input, name: "Rent", toAccountId: null });
const { categoryId: _c, ...rest } = input;
assert.equal(repeatingInputSchema.parse({ ...rest, type: "transfer", toAccountId: "b" }).categoryId, null);
for (const bad of [
  { ...input, name: "  " }, { ...input, every: 0 }, { ...input, every: 366 }, { ...input, every: 1.5 }, { ...input, unit: "hour" },
  { ...input, start: "2026-02-30" }, { ...input, amount: 0 }, { ...input, nextDue: "2026-12-21" }, rest, { ...rest, type: "transfer", toAccountId: "a" },
]) assert.equal(repeatingInputSchema.safeParse(bad).success, false, JSON.stringify(bad));

console.log("check-repeating: ok");
