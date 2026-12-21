// Run: npm run check. Updating a phone from before transactions said which date they pay.
import assert from "node:assert/strict";

import { createTestDataSource } from "./sqlite-harness.mjs";

const { linkPastOnce } = await import("@/infrastructure/database/link-past");
const { seedOnce } = await import("@/infrastructure/database/seed");
const { SQLiteRepeatingRepository } = await import("@/infrastructure/database/repositories/sqlite-repeating.repository");
const { openDates } = await import("@/domain/repeating");

const ds = createTestDataSource();
await seedOnce(ds);
ds.client.exec("DELETE FROM settings WHERE key = 'repeatingLinked'"); // a phone from before the flag
const one = (sql) => ds.client.prepare(sql).get();
const { id: cash } = one("SELECT id FROM accounts");
const { id: food } = one("SELECT id FROM categories WHERE kind = 'expense'");
ds.client.exec(`INSERT INTO repeating_payments (id, type, name, amount, account_id, category_id, unit, every, start, next_due)
  VALUES ('rent', 'expense', 'Rent', 50000, '${cash}', '${food}', 'month', 1, '2026-09-21', '2026-10-21')`);
const add = (id, date, amount, repeating = null) =>
  ds.client.prepare("INSERT INTO transactions (id, type, amount, account_id, category_id, date, note, repeating_id) VALUES (?, 'expense', ?, ?, ?, ?, 'rent', ?)").run(id, amount, cash, food, date, repeating);
add("sep", "2026-09-21", 50000, "rent"); // recorded with Paid: the date had already moved on
add("oct", "2026-10-22", 50000);
add("nov", "2026-11-19", 52000);
add("far", "2026-12-21", 90000); // too different: it was due before the update, so it still is

const dues = () => Object.fromEntries(ds.client.prepare("SELECT id, repeating_due FROM transactions").all().map((t) => [t.id, t.repeating_due]));
await linkPastOnce(ds);
assert.deepEqual(dues(), { sep: null, oct: "2026-10-21", nov: "2026-11-21", far: null });
const repo = new SQLiteRepeatingRepository(ds);
assert.deepEqual(openDates((await repo.list())[0], await repo.links(), "2026-12-21"), ["2026-12-21"]);

// Only once: a link removed later stays removed
ds.client.exec("UPDATE transactions SET repeating_id = NULL, repeating_due = NULL WHERE id = 'nov'");
await linkPastOnce(ds);
assert.equal(dues().nov, null);

console.log("check-link-past: ok");
