// Run: npm run check. A four-month fixture where every rule has something to say.
import assert from "node:assert/strict";

const { buildInsights, duePayments, insightWindow, repeatSuggestions, upcomingPayments } = await import("@/domain/insights");
const { cumulativeSpend } = await import("@/domain/summary");

const e = (date, amount, categoryId, note = null) => ({ type: "expense", amount, categoryId, date, note });
const i = (date, amount) => ({ type: "income", amount, categoryId: "salary", date, note: null });

const month = (m) => [
  i(`2026-${m}-01`, 60_000_00),
  e(`2026-${m}-01`, 15_000_00, "rent"),
  e(`2026-${m}-05`, 649_00, "bills", "Netflix"),
  e(`2026-${m}-10`, 1_000_00, "food"),
];
const txs = [
  ...month("09"),
  ...month("10"),
  e("2026-10-20", 20_000_00, "shopping"), // October saved less
  ...month("11"),
  e("2026-11-10", 119_00, "bills", "Spotify"), // only twice: not recurring
  i("2026-12-01", 60_000_00),
  e("2026-12-01", 15_000_00, "rent"),
  e("2026-12-05", 649_00, "bills", "netflix "), // same note, other case and spacing
  e("2026-12-10", 119_00, "bills", "Spotify"),
  e("2026-12-03", 1_000_00, "food"),
  e("2026-12-08", 1_000_00, "food"),
  e("2026-12-12", 1_000_00, "food"),
];
const names = { rent: "Rent", food: "Food", bills: "Bills", shopping: "Shopping" };
const input = { transactions: txs, today: "2026-12-17", startDay: 1, budget: 25_000_00, categoryName: (id) => names[id] };

assert.deepEqual(insightWindow("2026-12-17", 1), { start: "2026-09-01", end: "2026-12-18" });

const insights = buildInsights(input);
const byKind = Object.fromEntries(insights.map((x) => [x.kind, x]));
assert.deepEqual(Object.keys(byKind).sort(), ["biggest", "budget-risk", "no-spend", "recurring", "savings", "unusual"]);

// Dec 1-17 spent 18,768 → ₹1,104/day → 25,000 reached on day 23
assert.match(byKind["budget-risk"].body, /₹25,000 budget around 23 Dec/);
assert.equal(insights[0].kind, "budget-risk", "the actionable warning ranks first");

// Food: 3,000 so far against 1,000 by the 17th in each of the last three months
assert.equal(byKind.unusual.title, "Food is up");
assert.match(byKind.unusual.body, /^3\.0× your usual/);
assert.equal(byKind.unusual.categoryId, "food");
assert.equal(insights.filter((x) => x.kind === "unusual").length, 1, "rent and bills are at their usual level");

// Netflix four months running (note matched ignoring case/spaces); Spotify only twice
assert.match(byKind.recurring.body, /Netflix is a regular payment: ₹649 a month/i);
assert.doesNotMatch(byKind.recurring.body, /Spotify/);

// Rent has no note, so it isn't a known regular payment and can be the biggest one-off
assert.match(byKind.biggest.body, /₹15,000 on Rent, 1 Dec/);
// A recurring payment is never the "biggest one-off", and a note equal to the category isn't repeated
const withNotes = txs.map((t) => (t.categoryId === "rent" ? { ...t, note: "Rent" } : t));
const notes = Object.fromEntries(buildInsights({ ...input, transactions: withNotes }).map((x) => [x.kind, x]));
assert.match(notes.recurring.body, /Rent ₹15,000/);
assert.match(notes.biggest.body, /^₹1,000 on Food, /, "rent is regular, so a food expense is the biggest one-off");
const lunch = [...withNotes, { type: "expense", amount: 2_000_00, categoryId: "food", date: "2026-12-14", note: "food" }];
assert.match(buildInsights({ ...input, transactions: lunch }).find((x) => x.kind === "biggest").body, /^₹2,000 on Food, 14 Dec\.$/);
// Spent on 1, 3, 5, 8, 10, 12 Dec; days 1-16 → 10 quiet days
assert.equal(byKind["no-spend"].title, "10 no-spend days");
// November kept 72% (60,000 - 16,649); October 39% (60,000 - 36,649)
assert.equal(byKind.savings.title, "You saved more");
assert.match(byKind.savings.body, /kept 72% of your income last month, up from 39%/);

// Upcoming: Netflix on 5 Sep, 5 Oct, 5 Nov, 5 Dec → every ~30 days → next about 4 Jan
assert.deepEqual(upcomingPayments(txs, "2026-12-17"), [{ name: "netflix", amount: 649_00, categoryId: "bills", due: "2027-01-04" }]);
assert.deepEqual(upcomingPayments(txs, "2026-12-17", 10), [], "beyond the horizon");
assert.equal(upcomingPayments(txs, "2027-01-08").length, 1, "a few days overdue still shows (maybe not logged yet)");
assert.deepEqual(upcomingPayments(txs, "2027-01-12"), [], "long overdue: no longer expected");
assert.deepEqual(upcomingPayments(withNotes, "2026-12-17").map((u) => u.name), ["Rent", "netflix"], "soonest first");

// Suggestions: what looks monthly and isn't tracked or refused, biggest first
const suggested = (list, today, skip = []) => repeatSuggestions(list, today, new Set(skip)).map((x) => [x.key, x.amount, x.last]);
assert.deepEqual(suggested(withNotes, "2026-12-17"), [["rent", 15_000_00, "2026-12-01"], ["netflix", 649_00, "2026-12-05"]]);
assert.deepEqual(suggested(withNotes, "2026-12-17", ["rent"]).map(([key]) => key), ["netflix"]);
assert.deepEqual(suggested(txs, "2027-01-12"), [], "stopped coming");

// Payments that fell due during a gap
assert.deepEqual(duePayments(txs, { start: "2027-01-01", end: "2027-01-10" }).map((d) => [d.name, d.amount, d.due]), [["netflix", 649_00, "2027-01-04"]]);
assert.equal(duePayments(txs, { start: "2027-01-01", end: "2027-02-10" }).length, 2, "two months away: two payments");
assert.deepEqual(duePayments(txs, { start: "2026-12-10", end: "2026-12-17" }), [], "already recorded");

// Unrecorded money is never an insight of its own, nor a regular payment
const lost = ["09", "10", "11", "12"].map((m) => e(`2026-${m}-09`, 9_000_00, "unrecorded", "lost"));
const withLost = buildInsights({ ...input, transactions: [...txs, e("2026-12-09", 40_000_00, "unrecorded"), ...lost] });
assert.ok(!withLost.some((x) => x.categoryId === "unrecorded"));
assert.doesNotMatch(withLost.find((x) => x.kind === "recurring").body, /lost/i);

// Thresholds and guards
const noBudget = buildInsights({ ...input, budget: null });
assert.ok(!noBudget.some((x) => x.kind === "budget-risk"));
assert.ok(!buildInsights({ ...input, budget: 40_000_00 }).some((x) => x.kind === "budget-risk"), "on pace: no warning");
const mild = txs.filter((t) => !(t.categoryId === "food" && t.date === "2026-12-12")); // 2,000 vs 1,000 is still 2×
assert.ok(buildInsights({ ...input, transactions: mild }).some((x) => x.kind === "unusual"));
const usual = txs.filter((t) => !(t.categoryId === "food" && t.date >= "2026-12-08")); // 1,000 = usual
assert.ok(!buildInsights({ ...input, transactions: usual }).some((x) => x.kind === "unusual"));
const fresh = txs.filter((t) => t.date >= "2026-12-05");
assert.deepEqual(buildInsights({ ...input, transactions: fresh }), [], "under two weeks of history: nothing");
const twoMonths = txs.filter((t) => t.date >= "2026-11-01");
assert.ok(!buildInsights({ ...input, transactions: twoMonths }).some((x) => x.kind === "unusual"), "needs two months to know 'usual'");
assert.ok(!buildInsights({ ...input, today: "2026-12-03" }).some((x) => x.kind === "no-spend"), "too early in the month");
assert.deepEqual(buildInsights({ ...input, transactions: [] }), []);

// Trend series: running totals per day, stopping today; per month for a year
const dec = { start: "2026-12-01", end: "2027-01-01" };
const series = cumulativeSpend(txs, dec, "day", "2026-12-17");
assert.equal(series.length, 17);
assert.equal(series[0], 15_000_00);
assert.equal(series[2], 16_000_00);
assert.equal(series[16], 18_768_00);
assert.equal(cumulativeSpend(txs, dec, "day").length, 31, "a past month runs to its end");
assert.deepEqual(cumulativeSpend(txs, dec, "day", "2026-11-30"), [], "nothing before the period");
const year = cumulativeSpend(txs, { start: "2026-01-01", end: "2027-01-01" }, "month");
assert.equal(year.length, 12);
assert.equal(year[7], 0, "nothing before September");
assert.equal(year[8], 16_649_00);
assert.equal(year[11], 16_649_00 + 36_649_00 + 16_768_00 + 18_768_00);

console.log("check-insights: ok");
