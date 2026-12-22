import { CATEGORY_COLOR_COUNT } from "@/domain/entities/category";

import type { DataSource, Db } from "./data-source";
import { hasRun, LINKED_KEY } from "./link-past";
import { accounts, categories, settings } from "./schema";

export const SEEDED_KEY = "seeded";

const EXPENSE = [
  "Food", "Groceries", "Transport", "Fuel", "Rent", "Bills", "Shopping",
  "Health", "Entertainment", "Education", "Travel", "Subscriptions", "Other",
];
const INCOME = ["Salary", "Freelance", "Interest", "Gift", "Investment", "Other"];

/**
 * First launch only: a Cash account and default categories. A flag (not "is the table empty")
 * decides, so a person who archives or merges everything never gets defaults back.
 */
export async function seedOnce(ds: DataSource): Promise<void> {
  // Every launch but one ends here, without opening the transaction's own connection.
  if (await hasRun(ds.db, SEEDED_KEY)) return;
  await ds.exclusive(async (tx) => {
    if (await hasRun(tx, SEEDED_KEY)) return;

    await insertDefaults(tx, ds.newId);
  });
}

/** What a new app starts with. Expects empty tables. */
export async function insertDefaults(tx: Db, newId: () => string): Promise<void> {
  await tx.insert(accounts).values({ id: newId(), name: "Cash", type: "cash" });
  await tx.insert(categories).values([
    ...EXPENSE.map((name, i) => ({ id: newId(), name, kind: "expense" as const, colorIndex: i % CATEGORY_COLOR_COUNT, sortOrder: i })),
    ...INCOME.map((name, i) => ({ id: newId(), name, kind: "income" as const, colorIndex: i % CATEGORY_COLOR_COUNT, sortOrder: i })),
  ]);
  // Nothing from before to link: without the flag, the next start would link entries the person said no to.
  await tx.insert(settings).values([SEEDED_KEY, LINKED_KEY].map((key) => ({ key, value: "1" })));
}
