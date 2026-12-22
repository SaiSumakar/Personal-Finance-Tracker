// Run: npm run check. When days count as missed, and the maths of unrecorded money.
import assert from "node:assert/strict";

const { missedDays, splitByMonth, takenMessage, unrecordedFor } = await import("@/domain/catch-up");
const { addDays } = await import("@/domain/dates");

const today = "2026-12-20";
const windowStart = addDays(today, -60);
const entry = (date, entered = date) => ({ date, createdAt: new Date(`${entered}T13:00:00`) });
/** Recorded every `step` days, the latest `ago` days before today. */
const every = (step, ago, count = 20) => Array.from({ length: count }, (_, i) => entry(addDays(today, -ago - i * step))).filter((e) => e.date >= windowStart);
const gap = (entries, extra = {}) => missedDays({ entries, windowStart, hasOlder: false, today, settledTo: null, ...extra });

// Daily: one quiet day is normal, two is a gap. Today never counts.
assert.equal(gap(every(1, 1)), null);
assert.equal(gap(every(1, 2)), null);
assert.deepEqual(gap(every(1, 3)), { first: "2026-12-18", last: "2026-12-19", count: 2, long: false });
// Weekly: a normal week is never a gap (6 quiet days usual, so 8 needed)
assert.equal(gap(every(7, 7)), null);
assert.equal(gap(every(7, 8)), null);
assert.equal(gap(every(7, 9)).count, 8);
// Very rare: capped at 10
assert.equal(gap(every(12, 11, 6)).count, 10);
// New people: three days, and nothing at all before the first entry
assert.equal(gap([]), null);
assert.equal(gap([entry("2026-12-17")]), null);
assert.equal(gap([entry("2026-12-16")]).count, 3);
assert.equal(gap([entry("2026-12-19")]), null, "day 2 of use: the weeks before the first entry aren't missed (were 59 days)");
assert.equal(gap([entry("2026-12-18"), entry("2026-12-19")]), null);

// Logging today (or for two days) before catching up keeps the gap open, then lets it go
const lapse = every(1, 6); // latest on the 14th
assert.deepEqual(gap([...lapse, entry(today)]), { first: "2026-12-15", last: "2026-12-19", count: 5, long: false });
assert.equal(gap([...lapse, entry("2026-12-19"), entry("2026-12-18")]).last, "2026-12-17");
assert.equal(gap([...lapse, entry("2026-12-19"), entry("2026-12-18"), entry("2026-12-17")]), null);
// Being in the app counts even when the entry is for another day
assert.equal(gap([...every(1, 3), entry("2026-12-10", "2026-12-19"), entry("2026-12-10", "2026-12-18")]), null);

// Settled days are done; only later ones can open a new gap
assert.equal(gap(lapse, { settledTo: "2026-12-19" }), null);
assert.equal(gap(lapse, { settledTo: "2026-12-18" }), null);
assert.deepEqual(gap(lapse, { settledTo: "2026-12-16" }), { first: "2026-12-17", last: "2026-12-19", count: 3, long: false });

// Long gaps, including longer than the window
assert.equal(gap(every(1, 15)).long, false, "14 days");
assert.equal(gap(every(1, 16)).long, true, "15 days");
assert.deepEqual(gap([], { hasOlder: true }), { first: windowStart, last: "2026-12-19", count: 60, long: true });

// Splitting leftover money: exact, per budget month
const sum = (parts) => parts.reduce((t, p) => t + p.amount, 0);
assert.deepEqual(splitByMonth(1200_00, "2026-12-16", "2026-12-19", 1), [{ amount: 1200_00, date: "2026-12-19" }]);
assert.deepEqual(splitByMonth(1000_00, "2026-11-29", "2026-12-03", 1), [{ amount: 400_00, date: "2026-11-30" }, { amount: 600_00, date: "2026-12-03" }]);
assert.deepEqual(splitByMonth(1000_00, "2026-12-23", "2026-12-26", 25).map((p) => p.date), ["2026-12-24", "2026-12-26"], "months start on the 25th");
for (const amount of [1, 99, 100, 333_33, 98_765_43]) {
  const parts = splitByMonth(amount, "2026-10-20", "2026-12-19", 1);
  assert.equal(sum(parts), amount);
  assert.ok(parts.every((p) => p.amount > 0 && Number.isInteger(p.amount)));
}

// Which leftover a forgotten expense belongs to
const left = [
  { id: "dec", accountId: "bank", date: "2026-12-19" },
  { id: "nov", accountId: "bank", date: "2026-11-30" },
  { id: "cash", accountId: "cash", date: "2026-12-19" },
];
assert.equal(unrecordedFor(left, "bank", "2026-12-05")[0].id, "dec");
assert.deepEqual(unrecordedFor(left, "bank", "2026-11-20").map((u) => u.id), ["nov", "dec"], "a part per month, oldest first");
assert.deepEqual(unrecordedFor(left, "bank", "2026-12-20"), [], "bought after the check");
assert.deepEqual(unrecordedFor(left, "card", "2026-12-05"), []);
assert.deepEqual(unrecordedFor(left, "bank", "2026-10-03").map((u) => u.id), ["nov", "dec"], "long before the gap: still left out of the check");
assert.deepEqual(unrecordedFor(left, "bank", "2026-10-03", "2026-11-01"), [], "before the balance was typed in: already inside it");
assert.equal(unrecordedFor(left, "bank", "2026-11-20", "2026-11-01").length, 2, "after it: as before");

// Taking from unrecorded money is said out loud, with the part that left the balance (issue 5)
assert.equal(
  takenMessage({ amount: 320_00, from: ["2026-12-21"], extra: 70_00, left: 0 }, "Transport"),
  "₹320 · Transport. ₹250 of it was already in Unrecorded (21 Dec); the other ₹70 came off the balance",
);
assert.equal(
  takenMessage({ amount: 200_00, from: ["2026-11-30", "2026-12-19", "2026-12-19"], extra: 0, left: 50_00 }, "Food"),
  "₹200 · Food. Already in Unrecorded (30 Nov, 19 Dec), so the balance stays. ₹50 still unrecorded",
);
assert.match(takenMessage({ amount: 100_00, from: ["2026-12-19"], extra: 0, left: 0 }, "Food"), /Nothing left unrecorded$/);

// A backdated entry doesn't mean Trace was used before the window (N5): the first-use day decides
const { findMissed } = await import("@/features/catch-up/missed");
const yesterday = [entry("2026-12-19", "2026-12-19")];
assert.equal(findMissed(yesterday, "2026-12-19", today, null), null, "started yesterday: nothing to catch up");
assert.deepEqual(findMissed(yesterday, "2026-08-01", today, null)?.last, "2026-12-18", "used since August: the gap shows");

console.log("check-catch-up: ok");
