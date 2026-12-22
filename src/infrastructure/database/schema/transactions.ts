import { getTableColumns, isNull, sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { TRANSACTION_TYPES } from "@/domain/entities/transaction";

import { accounts } from "./accounts";
import { timestamps } from "./columns";
import { categories } from "./categories";
import { repeatingPayments } from "./repeating-payments";

export const transactions = sqliteTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    type: text("type", { enum: TRANSACTION_TYPES }).notNull(),
    // Minor units (paise), always positive; the type gives the direction.
    amount: integer("amount").notNull(),
    // Expense and transfer: money leaves here. Income: money arrives here.
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    toAccountId: text("to_account_id").references(() => accounts.id, { onDelete: "restrict" }),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "restrict" }),
    // Local calendar day, "YYYY-MM-DD".
    date: text("date").notNull(),
    note: text("note"),
    // The repeating payment this pays, and which of its dates.
    repeatingId: text("repeating_id").references(() => repeatingPayments.id, { onDelete: "set null" }),
    repeatingDue: text("repeating_due"),
    ...timestamps,
    // Set when the person deletes it: kept a day for Undo, then removed for good (purgeDeleted).
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
  },
  (t) => [
    index("transactions_date_idx").on(t.date),
    index("transactions_account_idx").on(t.accountId),
    index("transactions_to_account_idx").on(t.toAccountId),
    index("transactions_category_idx").on(t.categoryId),
    // One date can only be paid once, by an entry that isn't deleted.
    uniqueIndex("transactions_repeating_idx").on(t.repeatingId, t.repeatingDue).where(sql`${t.deletedAt} IS NULL`),
    // Money and shape rules repeat the zod schema, so no code path can store a broken row.
    check("transactions_amount_check", sql`typeof(${t.amount}) = 'integer' AND ${t.amount} > 0`),
    check("transactions_date_check", sql`${t.date} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`),
    check(
      "transactions_shape_check",
      sql`(${t.type} = 'transfer' AND ${t.toAccountId} IS NOT NULL AND ${t.toAccountId} <> ${t.accountId} AND ${t.categoryId} IS NULL)
        OR (${t.type} IN ('expense', 'income') AND ${t.toAccountId} IS NULL AND ${t.categoryId} IS NOT NULL)`,
    ),
  ],
);

/** Rows the person hasn't deleted. Every read of transactions goes through this. */
export const notDeleted = () => isNull(transactions.deletedAt);

/** Every column but deletedAt: what the rest of the app (and a backup) sees of a transaction. */
const { deletedAt: _deletedAt, ...transactionColumns } = getTableColumns(transactions);
export { transactionColumns };
