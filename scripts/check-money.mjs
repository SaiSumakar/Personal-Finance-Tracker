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

const { parseMoney, MAX_AMOUNT } = await import("../src/domain/money.ts");
assert.equal(parseMoney("1,250.5"), 125050);
assert.equal(parseMoney("₹ 499"), 49900);
assert.equal(parseMoney("12."), 1200);
assert.equal(parseMoney(".5"), 50);
assert.equal(parseMoney("0.07"), 7);
assert.equal(parseMoney("1,00,000"), 10000000);
assert.equal(parseMoney("0"), 0);
// One comma before the last one or two digits is a point; any other comma groups digits
assert.equal(parseMoney("12,50"), 1250, "was read as ₹1,250");
assert.equal(parseMoney("12,5"), 1250);
assert.equal(parseMoney("1,500"), 150000);
assert.equal(parseMoney("1,250.50"), 125050);
// floats never enter: 0.1 + 0.2 typed as text stays exact
assert.equal(parseMoney("0.1") + parseMoney("0.2"), parseMoney("0.3"));
for (const bad of ["", ".", "abc", "-5", "1.234", "1.2.3", "12e3", "1 000.5x"]) {
  assert.equal(parseMoney(bad), null, `should reject ${JSON.stringify(bad)}`);
}
assert.equal(parseMoney(String(MAX_AMOUNT / 100)), MAX_AMOUNT);
assert.equal(parseMoney(String(MAX_AMOUNT / 100 + 1)), null);

// minorToInput: sign once, then the absolute value; positives unchanged
const { minorToInput, amountError } = await import("../src/domain/money.ts");
assert.equal(minorToInput(-5), "-0.05");
assert.equal(minorToInput(-125050), "-1250.50");
assert.equal(minorToInput(-120000), "-1200");
assert.equal(minorToInput(0), "0");
for (const minor of [5, 125050, 120000]) assert.equal(parseMoney(minorToInput(minor)), minor, "round trip");
// amountError: too large is named, everything else keeps the caller's message
assert.equal(amountError("5000000000000", "x"), "That amount is too large.");
assert.equal(amountError("1000000000001", "x"), "That amount is too large.");
assert.equal(amountError("0", "x"), "x");
assert.equal(amountError("", "x"), "x");
assert.equal(amountError("abc", "x"), "x");
console.log("check-money parse: ok");
