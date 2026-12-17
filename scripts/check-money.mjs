// Run: node scripts/check-money.mjs
import assert from "node:assert/strict";
import { formatMoney } from "../src/domain/money.ts";

assert.equal(formatMoney(0), "₹0");
assert.equal(formatMoney(14238000), "₹1,42,380");
assert.equal(formatMoney(892050), "₹8,920.50");
assert.equal(formatMoney(5), "₹0.05");
assert.equal(formatMoney(-794000), "−₹7,940");
assert.equal(formatMoney(125000000000), "₹1,25,00,00,000");
// 0.1 + 0.2 in paise stays exact
assert.equal(formatMoney(10 + 20), "₹0.30");
assert.throws(() => formatMoney(12.5), RangeError);
assert.throws(() => formatMoney(Number.NaN), RangeError);
console.log("check-money: ok");
