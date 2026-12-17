import { eq } from "drizzle-orm";

import { CATEGORY_COLOR_COUNT } from "@/domain/entities/category";

import type { DataSource } from "./data-source";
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
  await ds.exclusive(async (tx) => {
    const done = await tx.select().from(settings).where(eq(settings.key, SEEDED_KEY)).limit(1);
    if (done.length > 0) return;

    await tx.insert(accounts).values({ id: ds.newId(), name: "Cash", type: "cash" });
    await tx.insert(categories).values([
      ...EXPENSE.map((name, i) => ({ id: ds.newId(), name, kind: "expense" as const, colorIndex: i % CATEGORY_COLOR_COUNT, sortOrder: i })),
      ...INCOME.map((name, i) => ({ id: ds.newId(), name, kind: "income" as const, colorIndex: i % CATEGORY_COLOR_COUNT, sortOrder: i })),
    ]);
    await tx.insert(settings).values({ key: SEEDED_KEY, value: "1" });
  });
}
