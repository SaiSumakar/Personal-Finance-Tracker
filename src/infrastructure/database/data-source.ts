import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";

/** The Drizzle surface repositories use; satisfied by the Expo driver in the app and node:sqlite in checks. */
export type Db = SQLiteAsyncDatabase<"sync", unknown>;

export type DataSource = {
  db: Db;
  /** Runs `fn` in one exclusive transaction: all its writes land together or not at all. */
  exclusive: <T>(fn: (tx: Db) => Promise<T>) => Promise<T>;
  newId: () => string;
};
