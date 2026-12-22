import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { REPEAT_UNITS } from "@/domain/entities/repeating";
import { TRANSACTION_TYPES } from "@/domain/entities/transaction";

import { accounts } from "./accounts";
import { categories } from "./categories";
import { sqlList, timestamps } from "./columns";

export const repeatingPayments = sqliteTable(
  "repeating_payments",
  {
    id: text("id").primaryKey(),
    type: text("type", { enum: TRANSACTION_TYPES }).notNull(),
    name: text("name").notNull(),
    // Money and accounts mean what they do on a transaction.
    amount: integer("amount").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    toAccountId: text("to_account_id").references(() => accounts.id, { onDelete: "restrict" }),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "restrict" }),
    unit: text("unit", { enum: REPEAT_UNITS }).notNull(),
    every: integer("every").notNull(),
    // Local calendar days, "YYYY-MM-DD".
    start: text("start").notNull(),
    nextDue: text("next_due").notNull(),
    pausedAt: integer("paused_at", { mode: "timestamp" }),
    ...timestamps,
  },
  (t) => [
    check("repeating_amount_check", sql`typeof(${t.amount}) = 'integer' AND ${t.amount} > 0`),
    check("repeating_every_check", sql`typeof(${t.every}) = 'integer' AND ${t.every} BETWEEN 1 AND 365`),
    check("repeating_unit_check", sql`${t.unit} IN (${sqlList(REPEAT_UNITS)})`),
    check("repeating_start_check", sql`${t.start} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`),
    check("repeating_next_due_check", sql`${t.nextDue} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`),
    check(
      "repeating_shape_check",
      sql`(${t.type} = 'transfer' AND ${t.toAccountId} IS NOT NULL AND ${t.toAccountId} <> ${t.accountId} AND ${t.categoryId} IS NULL)
        OR (${t.type} IN ('expense', 'income') AND ${t.toAccountId} IS NULL AND ${t.categoryId} IS NOT NULL)`,
    ),
  ],
);
