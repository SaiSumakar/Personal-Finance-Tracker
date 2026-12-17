import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { CATEGORY_KINDS } from "@/domain/entities/category";

export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    kind: text("kind", { enum: CATEGORY_KINDS }).notNull(),
    colorIndex: integer("color_index").notNull().default(0),
    icon: text("icon"),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: integer("archived_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("categories_name_kind_unique").on(sql`lower(${t.name})`, t.kind),
    check("categories_kind_check", sql`${t.kind} IN ('expense', 'income')`),
    check("categories_color_check", sql`${t.colorIndex} BETWEEN 0 AND 7`),
  ],
);
