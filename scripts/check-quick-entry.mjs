// Run: npm run check
import assert from "node:assert/strict";

const q = await import("@/domain/quick-entry");

const type = (keys) => keys.reduce((text, key) => q.pressKey(text, key), "");
assert.equal(type(["1", "2", "0"]), "120");
assert.equal(type(["1", "2", "0", "+", "8", "0"]), "120+80");
assert.equal(type(["+"]), "", "can't start with an operator");
assert.equal(type(["5", "+", "-"]), "5-", "operator replaces operator");
assert.equal(type(["."]), "0.");
assert.equal(type(["1", ".", "5", "0", "9"]), "1.50", "two paise digits max");
assert.equal(type(["1", ".", "."]), "1.", "one point per number");
assert.equal(type(["1", ".", "5", "+", "2", ".", "2", "5"]), "1.5+2.25", "each number gets its own point");
assert.equal(type(["0", "0", "7"]), "7", "no leading zeros");
assert.equal(type(["4", "2", "back"]), "4");
assert.equal(type(["4", "2", "clear"]), "");

assert.equal(q.evaluateAmount("120+80"), 20000);
assert.equal(q.evaluateAmount("120+"), 12000, "trailing operator ignored while typing");
assert.equal(q.evaluateAmount("500-120.50"), 37950);
assert.equal(q.evaluateAmount("0.1+0.2"), 30, "exact, no float drift");
assert.equal(q.evaluateAmount("100-100"), null, "zero isn't an amount");
assert.equal(q.evaluateAmount("100-200"), null, "negative isn't an amount");
assert.equal(q.evaluateAmount(""), null);
assert.equal(q.evaluateAmount("0."), null);
assert.ok(q.hasOperator("120+80"));
assert.ok(!q.hasOperator("120+"));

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
assert.equal(q.suggestAccount("rent", history, ["cash", "bank"], "cash"), "bank");
assert.equal(q.suggestAccount("rent", history, ["cash"], "cash"), "cash", "archived account skipped");
assert.equal(q.suggestAccount("bills", history, ["cash", "bank"], "bank"), "bank");
assert.equal(q.suggestAccount("bills", history, ["cash", "bank"], "gone"), "cash");
assert.equal(q.suggestAccount("bills", history, [], null), null);

assert.equal(q.minorToInput(125050), "1250.50");
assert.equal(q.minorToInput(120000), "1200");
assert.equal(q.minorToInput(5), "0.05");
for (const minor of [1, 99, 100, 125050, 99999999]) assert.equal(q.evaluateAmount(q.minorToInput(minor)), minor, "round trip");

console.log("check-quick-entry: ok");
