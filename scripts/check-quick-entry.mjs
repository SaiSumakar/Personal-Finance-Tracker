// Run: npm run check
import assert from "node:assert/strict";

const q = await import("@/domain/quick-entry");

const { minorToInput, parseMoney } = await import("@/domain/money");

assert.equal(q.cleanAmountInput("120"), "120");
assert.equal(q.cleanAmountInput("007"), "7", "no leading zeros");
assert.equal(q.cleanAmountInput("."), "0.");
assert.equal(q.cleanAmountInput("1.509"), "1.50", "two paise digits max");
assert.equal(q.cleanAmountInput("1..5"), "1.5", "one point");
for (const [pasted, kept] of [["1,250", "1,250"], ["₹1,42,380", "1,42,380"], ["Rs. 1,250.50", "1250.50"], ["1,250.505", "1250.50"], ["1,,5", "1,5"], [",5", "5"]]) assert.equal(q.cleanAmountInput(pasted), kept, pasted);
// Typed key by key, "1,500" stays ₹1,500 (it used to turn into ₹1.50 at the comma)
let keyed = "";
for (const key of "1,500") keyed = q.cleanAmountInput(keyed + key);
assert.equal(parseMoney(keyed), 1_500_00, "1,500 key by key");
// A comma keyboard's point still works
for (const [typed, minor] of [["12,5", 12_50], ["12,50", 12_50], ["1,25", 1_25], ["12,", 12_00], ["₹1,42,380", 142_380_00]]) assert.equal(parseMoney(q.cleanAmountInput(typed)), minor, typed);
assert.equal(q.cleanAmountInput("₹ 1-2a"), "12", "only digits and a point survive");
assert.equal(q.cleanAmountInput("12345678901234567"), "1234567890123", "length capped");
assert.equal(q.cleanAmountInput(""), "");

// Ranking: frequent + recent + same time of day first; unused keep their order.
const at = (day, hour) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`);
const item = (categoryId, day, hour, extra = {}) => ({
  type: "expense", accountId: "cash", categoryId, note: null, date: day, createdAt: at(day, hour), ...extra,
});
const now = at("2026-12-17", 13);
const history = [
  item("food", "2026-12-16", 13),
  item("food", "2026-12-15", 13),
  item("transport", "2026-12-17", 9),
  item("transport", "2026-12-16", 9),
  item("transport", "2026-12-15", 9),
  item("rent", "2026-10-01", 10, { accountId: "bank" }),
];
const order = ["groceries", "food", "transport", "rent", "bills"];
const ranked = q.rankCategories(order, history, now, "2026-12-17");
assert.deepEqual(ranked.slice(0, 2), ["transport", "food"]);
assert.deepEqual(ranked.slice(-2), ["groceries", "bills"], "unused keep sortOrder");
// At lunchtime two lunch entries beat one morning entry of the same age
const lunch = q.rankCategories(["food", "transport"], [item("transport", "2026-12-16", 9), item("food", "2026-12-16", 13)], now, "2026-12-17");
assert.equal(lunch[0], "food");
// Old habits fade: ten uses three months ago lose to three this week
const old = Array.from({ length: 10 }, () => item("shopping", "2026-09-10", 13));
const fresh = Array.from({ length: 3 }, () => item("food", "2026-12-15", 13));
assert.equal(q.rankCategories(["shopping", "food"], [...fresh, ...old], now, "2026-12-17")[0], "food");

// Note → category
const notes = [
  item("food", "2026-12-16", 20, { note: "Swiggy dinner" }),
  item("shopping", "2026-12-10", 12, { note: "Amazon" }),
  item("salary", "2026-12-01", 10, { type: "income", note: "Swiggy salary" }),
];
assert.equal(q.suggestCategoryForNote("swiggy", "expense", notes), "food");
assert.equal(q.suggestCategoryForNote("  AMAZON order ", "expense", notes), "shopping");
assert.equal(q.suggestCategoryForNote("swiggy", "income", notes), "salary", "matches the same type only");
assert.equal(q.suggestCategoryForNote("s", "expense", notes), null);
assert.equal(q.suggestCategoryForNote("zomato", "expense", notes), null);

// Account for a category: last used if still active, else the default, else the first
assert.equal(q.suggestAccount("rent", history, ["cash", "bank"]), "bank");
assert.equal(q.suggestAccount("rent", history, ["cash"]), "cash", "archived account skipped");
assert.equal(q.suggestAccount("bills", history, ["cash", "bank"]), "cash");
assert.equal(q.suggestAccount("bills", history, []), null);

// The account to start from: used most, then latest, and never an archived one
const paid = (accountId, extra) => item("food", "2026-12-16", 9, { accountId, ...extra });
assert.equal(q.mainAccount([paid("card"), paid("bank"), paid("bank")], ["cash", "bank", "card"]), "bank");
assert.equal(q.mainAccount([paid("card"), paid("bank")], ["cash", "bank", "card"]), "card", "tie: the latest");
assert.equal(q.mainAccount([paid("card"), paid("bank"), paid("bank")], ["cash", "card"]), "card", "archived skipped");
assert.equal(q.mainAccount([paid("bank", { type: "income" })], ["cash", "bank"]), "cash", "expenses only");
assert.equal(q.mainAccount([], []), null);

// Quick cards: habits only, likeliest for this time of day first
{
  const today = "2026-12-17";
  const buy = (note, rupees, days, hour, extra) => days.map((d) => item("food", `2026-12-${d}`, hour, { note, amount: rupees * 100, ...extra }));
  const cards = (items, hour = 8) =>
    q.quickCards([...items].sort((a, b) => (a.date < b.date ? 1 : -1)), at(today, hour), today).map((c) => `${c.note} ${c.amount / 100}`);
  const chai = buy("Chai", 20, ["14", "15", "16"], 8);
  const dinner = buy("Dinner", 150, ["14", "15", "16"], 21);

  assert.deepEqual(cards([...dinner, ...chai], 8), ["Chai 20", "Dinner 150"]);
  assert.deepEqual(cards([...chai, ...dinner], 21), ["Dinner 150", "Chai 20"]);
  assert.deepEqual(cards(chai.slice(1)), [], "two days aren't a habit");
  assert.deepEqual(cards(buy("Chai", 20, ["16", "16", "16"], 8)), [], "three on one day aren't either");
  assert.deepEqual(cards([...chai.slice(1), ...buy("Chai", 20, ["17"], 8)]), [], "today doesn't count yet");
  assert.deepEqual(cards(buy("Chai", 20, ["01", "02"], 8).concat(buy("Chai", 40, ["15"], 8))), [], "another price is another habit");
  assert.deepEqual(cards(buy("Juice", 60, ["01", "02"], 8)), []);
  assert.deepEqual(cards(buy("Juice", 60, ["01", "02", "03"], 8)), ["Juice 60"], "last used 14 days ago");
  const stopped = ["2026-12-02", "2026-12-01", "2026-11-30"].map((d) => item("food", d, 8, { note: "Juice", amount: 6000 }));
  assert.deepEqual(cards(stopped), [], "not used for 15 days");
  assert.deepEqual(cards(chai.map((c) => ({ ...c, type: "income" }))), [], "expenses only");
  assert.deepEqual(cards(chai.map((c) => ({ ...c, categoryId: "unrecorded" }))), [], "unrecorded money is not a habit");
  // A rent-like monthly payment never qualifies
  assert.deepEqual(cards(["2026-12-05", "2026-11-05", "2026-10-19"].map((d) => item("rent", d, 8, { note: "Rent", amount: 12000_00 }))), []);
  // Notes match loosely; the latest spelling and account win
  const [card] = q.quickCards(
    [item("food", "2026-12-16", 8, { note: " chai ", amount: 2000, accountId: "upi" }), item("food", "2026-12-15", 8, { note: "CHAI", amount: 2000 }), item("food", "2026-12-14", 8, { note: "Chai", amount: 2000 })],
    at(today, 8), today);
  assert.deepEqual({ ...card, key: 0 }, { key: 0, note: "chai", amount: 2000, categoryId: "food", accountId: "upi" });
  // Entries added on a later day get no time-of-day boost
  const late = chai.map((c) => ({ ...c, createdAt: at("2026-12-16", 21) })).slice(0, 2).concat(buy("Chai", 20, ["13"], 12));
  assert.deepEqual(cards([...late, ...buy("Dinner", 150, ["12", "13", "14"], 21)], 21)[0], "Dinner 150");
  // At most four, and adding one today leaves the order alone
  const many = ["A", "B", "C", "D", "E"].flatMap((n, i) => buy(n, 10 + i, ["12", "13", "14", "15", "16"].slice(0, 5 - (i % 3)), 8));
  assert.equal(cards(many).length, 4);
  assert.deepEqual(cards([...many, ...buy("D", 13, ["17", "17", "17", "17"], 8)]), cards(many));
}

assert.equal(minorToInput(125050), "1250.50");
assert.equal(minorToInput(120000), "1200");
assert.equal(minorToInput(5), "0.05");
for (const minor of [1, 99, 100, 125050, 99999999]) assert.equal(parseMoney(q.cleanAmountInput(minorToInput(minor))), minor, "round trip");

console.log("check-quick-entry: ok");
