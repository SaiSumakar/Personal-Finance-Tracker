import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { CATEGORY_KINDS } from "@/domain/entities/category";

import { MAX_COLOR_INDEX, sqlList, timestamps } from "./columns";

export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    kind: text("kind", { enum: CATEGORY_KINDS }).notNull(),
    colorIndex: integer("color_index").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: integer("archived_at", { mode: "timestamp" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("categories_name_kind_unique").on(sql`lower(${t.name})`, t.kind),
    check("categories_kind_check", sql`${t.kind} IN (${sqlList(CATEGORY_KINDS)})`),
    check("categories_color_check", sql`${t.colorIndex} BETWEEN 0 AND ${MAX_COLOR_INDEX}`),
  ],
);
