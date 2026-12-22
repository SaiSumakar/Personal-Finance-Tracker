// Run: npm run check. Pinned to India time, where the v1 app put late-evening entries on the wrong day.
process.env.TZ = "Asia/Kolkata";
import assert from "node:assert/strict";

const d = await import("@/domain/dates");

// 1:00 am IST on 1 Dec is 30 Nov in UTC; the local day must stay 1 Dec.
const lateNight = new Date("2026-11-30T19:30:00Z");
assert.equal(lateNight.toISOString().slice(0, 10), "2026-11-30");
assert.equal(d.toLocalDay(lateNight), "2026-12-01");

assert.ok(d.isLocalDay("2028-02-29"));
for (const bad of ["2026-02-29", "2026-13-01", "2026-1-01", "20261201", 20261201, null]) {
  assert.ok(!d.isLocalDay(bad), `should reject ${bad}`);
}

assert.equal(d.addDays("2026-12-31", 1), "2027-01-01");
assert.equal(d.addDays("2028-03-01", -1), "2028-02-29");
assert.equal(d.daysBetween("2026-12-17", "2027-01-01"), 15);

// Calendar month, half-open: the 31st is inside, the 1st of next month is not.
const dec = d.cycleRange("2026-12-31");
assert.deepEqual(dec, { start: "2026-12-01", end: "2027-01-01" });
assert.ok(d.inRange("2026-12-31", dec));
assert.ok(!d.inRange("2027-01-01", dec));

// Salary cycle starting on the 25th
assert.deepEqual(d.cycleRange("2026-12-17", 25), { start: "2026-11-25", end: "2026-12-25" });
assert.deepEqual(d.cycleRange("2026-12-25", 25), { start: "2026-12-25", end: "2027-01-25" });
assert.deepEqual(d.cycleRange("2027-01-10", 25), { start: "2026-12-25", end: "2027-01-25" });
assert.deepEqual(d.previousCycleRange("2026-12-17", 25), { start: "2026-10-25", end: "2026-11-25" });
assert.deepEqual(d.previousCycleRange("2027-01-05"), { start: "2026-12-01", end: "2027-01-01" });
// Out-of-range start days are clamped, so February still has a cycle start
assert.deepEqual(d.cycleRange("2027-02-28", 31), { start: "2027-02-28", end: "2027-03-28" });

assert.equal(d.cycleSoFar("2026-12-17", 1).elapsed, 17);
assert.deepEqual(d.cycleSoFar("2026-12-17", 1).soFar, { start: "2026-12-01", end: "2026-12-18" });
assert.deepEqual(d.previousCycles("2026-12-17", 1, 2).map((c) => c.start), ["2026-11-01", "2026-10-01"]);
assert.equal(d.dayLabel("2026-12-17", "2026-12-17"), "Today");
assert.equal(d.dayLabel("2026-12-16", "2026-12-17"), "Yesterday");
assert.equal(d.dayLabel("2025-12-16", "2026-12-17"), "Tue, 16 Dec 2025");

// Monday-start weeks across a year boundary
assert.deepEqual(d.weekRange("2027-01-01"), { start: "2026-12-28", end: "2027-01-04" });
assert.deepEqual(d.weekRange("2026-12-28"), { start: "2026-12-28", end: "2027-01-04" });
assert.deepEqual(d.yearRange("2026-06-15"), { start: "2026-01-01", end: "2027-01-01" });

// Periods for Home and Activity, and stepping between them
assert.deepEqual(d.periodRange("month", "2026-12-17", 25), { start: "2026-11-25", end: "2026-12-25" });
assert.deepEqual(d.periodRange("week", "2026-12-17"), { start: "2026-12-14", end: "2026-12-21" });
assert.deepEqual(d.shiftPeriod("month", d.periodRange("month", "2026-12-17"), -1), { start: "2026-11-01", end: "2026-12-01" });
assert.deepEqual(d.shiftPeriod("month", d.periodRange("month", "2026-12-17", 25), 1, 25), { start: "2026-12-25", end: "2027-01-25" });
assert.deepEqual(d.shiftPeriod("year", d.periodRange("year", "2026-12-17"), -1), { start: "2025-01-01", end: "2026-01-01" });
assert.deepEqual(d.shiftPeriod("week", d.periodRange("week", "2027-01-01"), -1), { start: "2026-12-21", end: "2026-12-28" });

// Like-for-like stretches: cut at the same point while the period is running, whole once it is over
const stretch = (period, day, today, startDay = 1) => {
  const range = d.periodRange(period, day, startDay);
  return d.sameStretch(period, range, d.shiftPeriod(period, range, -1, startDay), today);
};
assert.deepEqual(stretch("month", "2026-12-17", "2026-12-17"), { start: "2026-11-01", end: "2026-11-18" });
assert.deepEqual(stretch("month", "2026-12-31", "2026-12-31"), { start: "2026-11-01", end: "2026-12-01" }, "cut at the shorter month's end");
assert.deepEqual(stretch("month", "2026-11-05", "2026-12-17"), { start: "2026-10-01", end: "2026-11-01" }, "a past month compares whole");
assert.deepEqual(stretch("month", "2026-12-17", "2026-12-17", 25), { start: "2026-10-25", end: "2026-11-17" });
assert.deepEqual(stretch("week", "2026-12-17", "2026-12-17"), { start: "2026-12-07", end: "2026-12-11" });
assert.deepEqual(stretch("year", "2026-12-17", "2026-12-17"), { start: "2025-01-01", end: "2025-12-18" });
assert.deepEqual(stretch("year", "2026-12-31", "2026-12-31"), { start: "2025-01-01", end: "2026-01-01" });
assert.deepEqual(stretch("year", "2028-02-28", "2028-02-28"), { start: "2027-01-01", end: "2027-03-01" }, "leap day");

console.log("check-dates: ok");
