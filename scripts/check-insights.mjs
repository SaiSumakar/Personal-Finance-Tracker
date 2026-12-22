// Run: npm run check. A four-month fixture where every rule has something to say.
import assert from "node:assert/strict";

const { buildInsights, duePayments, percent, insightWindow, repeatSuggestions } = await import("@/domain/insights");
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
const input = { transactions: txs, today: "2026-12-17", startDay: 1, budget: 25_000_00, bills: [], caughtUpTo: null, skip: new Set(), categoryName: (id) => names[id] };

assert.deepEqual(insightWindow("2026-12-17", 1), { start: "2026-09-01", end: "2026-12-18" });

const insights = buildInsights(input);
const byKind = Object.fromEntries(insights.map((x) => [x.kind, x]));
assert.deepEqual(Object.keys(byKind).sort(), ["biggest", "no-spend", "recurring", "savings", "unusual"]);

// Dec 1-17 spent 18,768, but ₹15,000 of it is rent paid once: ₹222 a day besides it ends near ₹21,900, inside ₹25,000.
// (It used to warn "around 23 Dec", counting the rent as a daily rate.)
assert.equal(byKind["budget-risk"], undefined);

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

// Suggestions: what looks monthly and isn't tracked or refused, biggest first
const suggested = (list, today, skip = []) => repeatSuggestions(list, today, new Set(skip)).map((x) => [x.key, x.amount, x.last]);
assert.deepEqual(suggested(withNotes, "2026-12-17"), [["rent", 15_000_00, "2026-12-01"], ["netflix", 649_00, "2026-12-05"]]);
assert.deepEqual(suggested(withNotes, "2026-12-17", ["rent"]).map(([key]) => key), ["netflix"]);
assert.deepEqual(suggested(txs, "2027-01-12"), [], "stopped coming");

// Payments that fell due during a gap
assert.deepEqual(duePayments(txs, { start: "2027-01-01", end: "2027-01-10" }).map((d) => [d.name, d.amount, d.due]), [["netflix", 649_00, "2027-01-05"]]);
assert.equal(duePayments(txs, { start: "2027-01-01", end: "2027-02-10" }).length, 2, "two months away: two payments");
assert.deepEqual(duePayments(txs, { start: "2026-12-10", end: "2026-12-17" }), [], "already recorded");

// Unrecorded money is never an insight of its own, nor a regular payment
const lost = ["09", "10", "11", "12"].map((m) => e(`2026-${m}-09`, 9_000_00, "unrecorded", "lost"));
const withLost = buildInsights({ ...input, transactions: [...txs, e("2026-12-09", 40_000_00, "unrecorded"), ...lost] });
assert.ok(!withLost.some((x) => x.categoryId === "unrecorded"));
assert.doesNotMatch(withLost.find((x) => x.kind === "recurring").body, /lost/i);

// A 28-day recharge is suggested as one, not as monthly
const jio = ["2026-10-11", "2026-11-08", "2026-12-06"].map((d) => e(d, 299_00, "bills", "Jio"));
const rhythm = (list) => repeatSuggestions(list, "2026-12-21", new Set()).map((x) => [x.unit, x.every])[0];
assert.deepEqual(rhythm(jio), ["day", 28]);
assert.deepEqual(rhythm(["2026-10-05", "2026-11-05", "2026-12-05"].map((d) => e(d, 299_00, "bills", "Jio"))), ["month", 1]);

const kind = (transactions, today, k) => buildInsights({ ...input, transactions, today }).find((x) => x.kind === k);
// "Your usual" leaves out months from before the first entry, and doesn't run into the next month
const steady = ["2026-10-25", "2026-11-05", "2026-12-05"].map((d) => e(d, 1_000_00, "food"));
assert.equal(kind(steady, "2026-12-20", "unusual"), undefined, "only one full month known");
const rents = ["2025-12-01", "2026-01-01", "2026-02-01", "2026-03-01"].map((d) => e(d, 10_000_00, "rent"));
assert.match(kind([...rents, e("2026-03-15", 11_000_00, "rent")], "2026-03-31", "unusual").body, /^2\.1× .* about ₹10,000\.$/);
// Days from before the first entry aren't no-spend days
assert.equal(kind(Array.from({ length: 15 }, (_, n) => e(`2026-12-${String(n + 7).padStart(2, "0")}`, 100_00, "food")), "2026-12-22", "no-spend"), undefined);
// A payment that stopped is no longer a regular one
const stopped = [...["2026-09-02", "2026-10-02", "2026-11-02"].map((d) => e(d, 649_00, "bills", "Netflix")), e("2026-12-20", 100, "food")];
assert.equal(kind(stopped, "2026-12-31", "recurring"), undefined);

// Rent happens once: 200 a day besides it stays inside the budget, until bills still due don't fit
const settled = [e("2026-11-20", 100, "food"), { ...e("2026-12-01", 15_000_00, "rent"), repeatingId: "rent" }, ...[2, 3, 4, 5, 6, 7, 8].map((d) => e(`2026-12-0${d}`, 200_00, "food"))];
const risk = (bills) => buildInsights({ ...input, transactions: settled, today: "2026-12-08", budget: 30_000_00, bills }).find((x) => x.kind === "budget-risk")?.body;
assert.equal(risk([]), undefined);
assert.equal(risk([{ due: "2026-12-20", amount: 5_000_00 }]), undefined);
assert.match(risk([{ due: "2026-12-20", amount: 13_000_00 }]), /with ₹13,000 of bills still due, you'll pass your ₹30,000 budget around 20 Dec/);
assert.equal(risk([{ due: "2026-11-01", amount: 13_000_00 }]), undefined, "November's late bill doesn't come out of December's budget");
assert.match(risk([{ due: "2026-12-01", amount: 13_000_00 }]), /with ₹13,000 of bills still due/, "a bill late from earlier this month still counts");
assert.equal(buildInsights({ ...input, transactions: settled, today: "2026-12-08", budget: 30_000_00, bills: [{ due: "2026-12-20", amount: 13_000_00 }] })[0].kind, "budget-risk", "the actionable warning ranks first");

// ₹300 a day stays inside ₹30,000; one lump of unrecorded money or a one-off buy isn't a daily rate
const { UNRECORDED_ID } = await import("@/domain/catch-up");
const daily = [];
for (let d = new Date(2026, 8, 1); d <= new Date(2026, 11, 21); d.setDate(d.getDate() + 1)) daily.push(e(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, 300_00, "food"));
const riskWith = (lump) => buildInsights({ ...input, transactions: [...daily, lump], today: "2026-12-21", budget: 30_000_00, bills: [] }).find((x) => x.kind === "budget-risk");
assert.equal(riskWith(e("2026-11-30", 1, "food")), undefined, "the steady pace alone");
assert.equal(riskWith(e("2026-12-15", 20_000_00, UNRECORDED_ID)), undefined, "an unrecorded lump");
assert.equal(riskWith(e("2026-12-15", 20_000_00, "shopping", "Phone")), undefined, "a one-off buy");

// Days that look missed aren't no-spend days until they are caught up on; short quiet spells are
const logged = [...Array.from({ length: 10 }, (_, n) => `2026-11-${n + 20}`), "2026-12-01", "2026-12-02", "2026-12-05", "2026-12-12"].map((d) => e(d, 100_00, "food"));
const quiet = (extra) => buildInsights({ ...input, transactions: logged, today: "2026-12-13", ...extra }).find((x) => x.kind === "no-spend")?.title;
assert.equal(quiet({}), "2 no-spend days", "3 and 4 Dec; 6 to 11 look missed");
assert.equal(quiet({ caughtUpTo: "2026-12-11" }), "8 no-spend days");
assert.equal(quiet({ caughtUpTo: "2026-12-11", transactions: [...logged, e("2026-12-12", 500_00, "unrecorded")] }), "2 no-spend days", "money went missing in those days");

// Thresholds and guards
const noBudget = buildInsights({ ...input, budget: null });
assert.ok(!noBudget.some((x) => x.kind === "budget-risk"));
assert.ok(!buildInsights({ ...input, budget: 40_000_00 }).some((x) => x.kind === "budget-risk"), "on pace: no warning");
const mild = txs.filter((t) => !(t.categoryId === "food" && t.date === "2026-12-12")); // 2,000 vs 1,000 is still 2×
assert.ok(buildInsights({ ...input, transactions: mild }).some((x) => x.kind === "unusual"));
const usual = txs.filter((t) => !(t.categoryId === "food" && t.date >= "2026-12-08")); // 1,000 = usual
assert.ok(!buildInsights({ ...input, transactions: usual }).some((x) => x.kind === "unusual"));
const fresh = txs.filter((t) => t.date >= "2026-12-05");
// A new user: this month's rules speak without two weeks of history; comparisons wait.
const early = [e("2026-12-14", 400_00, "food"), e("2026-12-15", 300_00, "food"), e("2026-12-15", 250_00, "bills"), e("2026-12-16", 900_00, "shopping"), e("2026-12-17", 150_00, "food")];
assert.deepEqual(buildInsights({ ...input, transactions: early, budget: null }).map((x) => x.kind), ["biggest"], "five expenses this month: the biggest one");
// Four days of use at ₹500 a day passes ₹8,000 by month end; counting the 13 days before as zero spending wouldn't.
const earlyRisk = buildInsights({ ...input, transactions: early, budget: 8_000_00 }).find((x) => x.kind === "budget-risk");
assert.ok(earlyRisk, "rate from the first day used, not the 1st");
// Too little for any rule: plain totals instead.
const [first] = buildInsights({ ...input, transactions: early.slice(0, 3), budget: null });
assert.equal(first.kind, "so-far");
assert.equal(first.body, "₹950 spent across 3 expenses in 4 days, about ₹238 a day. Most went on Food: ₹700.");
assert.equal(buildInsights({ ...input, transactions: [e("2026-12-17", 120_00, "food")], budget: null })[0].body, "₹120 spent today across 1 expense.");
assert.deepEqual(buildInsights({ ...input, transactions: [i("2026-12-17", 500_00)], budget: null }), [], "income only: nothing to sum");
assert.ok(!buildInsights(input).some((x) => x.kind === "so-far"), "real insights replace it");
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

// Payments already tracked (or refused) aren't pointed out again, and a 28-day payment counts more than once a month
const only = (list, extra = {}) => Object.fromEntries(buildInsights({ ...input, transactions: list, budget: null, ...extra }).map((x) => [x.kind, x]));
assert.equal(only(withNotes, { skip: new Set(["netflix", "rent"]) }).recurring, undefined, "everything tracked: no suggestion");
assert.match(only(withNotes, { skip: new Set(["netflix"]) }).recurring.body, /^Looks like Rent is a regular payment/);
const gymFees = ["09-10", "10-10", "11-10", "12-10"].map((d) => e(`2026-${d}`, 2_000_00, "bills", "Gym"));
const recharge = ["09-20", "10-18", "11-15", "12-13"].map((d) => e(`2026-${d}`, 1_000_00, "bills", "Jio"));
// 2,000 + 1,000 × 30.4375 / 28 = 3,087.05
assert.match(only([...gymFees, ...recharge]).recurring.body, /About ₹3,087.05 a month in total/);

// Savings rate: a month that cost more than it brought in is said plainly; one cut off by the data's start isn't compared
const octTx = [i("2026-10-01", 10_000_00), e("2026-10-05", 25_000_00, "food")];
const novTx = [i("2026-11-01", 10_000_00), e("2026-11-05", 8_000_00, "food")];
const decTx = [e("2026-12-02", 100_00, "food")];
assert.equal(only([...octTx, ...novTx, ...decTx]).savings.body, "You kept 20% of your income last month; the month before you spent ₹15,000 more than you earned.");
assert.equal(only([...novTx, ...decTx]).savings.body, "You kept 20% of your income last month.");
assert.equal(only([i("2026-11-01", 10_000_00), e("2026-11-05", 25_000_00, "food"), ...decTx]).savings.body, "You spent ₹15,000 more than you earned last month.");
assert.equal(only([i("2026-11-02", 10_000_00), e("2026-11-05", 8_000_00, "food"), ...decTx]).savings, undefined, "data from the cycle's second day: not a full month");

// Month-end rent: due dates follow the calendar, not a rounded gap of days
const rent = ["2026-08-31", "2026-09-30", "2026-10-31", "2026-11-30"].map((d) => e(d, 20_000_00, "rent", "Flat rent"));
assert.deepEqual(duePayments(rent, { start: "2026-12-01", end: "2027-04-01" }).map((d) => d.due), ["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"]);

// Rounded shares never contradict the amount (N12)
assert.equal(percent(0.002), "less than 1%", "kept something: not 0%");
assert.equal(percent(0.998), "99%", "spent a little: not 100%");
assert.equal(percent(1), "100%");
assert.equal(percent(0), "0%");
assert.equal(percent(0.25), "25%");

console.log("check-insights: ok");
