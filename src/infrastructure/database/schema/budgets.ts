import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { categories } from "./categories";

/** The overall budget's id; a category budget's id is its category id, so each exists once. */
export const OVERALL_BUDGET_ID = "overall";

export const budgets = sqliteTable(
  "budgets",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
  },
  (t) => [
    uniqueIndex("budgets_category_unique").on(t.categoryId),
    check("budgets_amount_check", sql`typeof(${t.amount}) = 'integer' AND ${t.amount} > 0`),
  ],
);
