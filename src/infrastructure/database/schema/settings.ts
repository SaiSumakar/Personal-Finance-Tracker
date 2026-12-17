import { sqliteTable, text } from "drizzle-orm/sqlite-core";

// Key/value app settings; keys and value parsing live in the settings service.
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value"),
});

export type SettingRecord = typeof settings.$inferSelect;
