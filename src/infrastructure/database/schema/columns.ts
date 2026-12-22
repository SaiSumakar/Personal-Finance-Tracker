import { sql, type SQL } from "drizzle-orm";
import { integer } from "drizzle-orm/sqlite-core";

import { CATEGORY_COLOR_COUNT } from "@/domain/entities/category";

export const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
};

/** "'a', 'b'" for a CHECK ... IN (...) built from the domain's list, so the two never drift. */
export const sqlList = (values: readonly string[]): SQL => sql.raw(values.map((v) => `'${v}'`).join(", "));

/** Highest palette index, for the color CHECKs. */
export const MAX_COLOR_INDEX = sql.raw(String(CATEGORY_COLOR_COUNT - 1));
