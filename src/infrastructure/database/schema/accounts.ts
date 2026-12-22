import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { ACCOUNT_TYPES } from "@/domain/entities/account";

import { MAX_COLOR_INDEX, sqlList, timestamps } from "./columns";

export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    type: text("type", { enum: ACCOUNT_TYPES }).notNull(),
    // Minor units; may be negative (card debt). No current balance column: it is derived.
    openingBalance: integer("opening_balance").notNull().default(0),
    // The day openingBalance was true (YYYY-MM-DD). Transactions dated before it are already in it.
    // Null on accounts made before this existed: every transaction counts, as it always did.
    balanceAsOf: text("balance_as_of"),
    colorIndex: integer("color_index").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: integer("archived_at", { mode: "timestamp" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("accounts_name_unique").on(sql`lower(${t.name})`),
    check("accounts_type_check", sql`${t.type} IN (${sqlList(ACCOUNT_TYPES)})`),
    check("accounts_color_check", sql`${t.colorIndex} BETWEEN 0 AND ${MAX_COLOR_INDEX}`),
  ],
);
