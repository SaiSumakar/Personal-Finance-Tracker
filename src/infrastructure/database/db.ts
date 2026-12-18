import { randomUUID } from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { drizzle } from "drizzle-orm/expo-sqlite";
import { migrate } from "drizzle-orm/expo-sqlite/migrator";

import type { DataSource, Db } from "./data-source";
import migrations from "./migrations/migrations";

export const DATABASE_NAME = "trace.db";

let connection: SQLite.SQLiteDatabase | null = null;
let initializationPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** Opens the database, sets PRAGMAs and applies pending migrations. Safe to call repeatedly. */
export function initializeDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (connection) return Promise.resolve(connection);

  initializationPromise ??= (async () => {
    const opened = await SQLite.openDatabaseAsync(DATABASE_NAME);

    await opened.execAsync(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;
    `);

    await migrate(drizzle(opened), migrations);
    // Earlier category merges could leave a budget behind for a deleted category, which made
    // backups unrestorable. Cheap to repeat; a no-op once clean.
    await opened.execAsync(
      "DELETE FROM budgets WHERE category_id IS NOT NULL AND category_id NOT IN (SELECT id FROM categories);",
    );

    connection = opened;
    return opened;
  })().catch((error: unknown) => {
    // Allow "Try again" from the error screen to start over.
    initializationPromise = null;
    throw error;
  });

  return initializationPromise;
}

/** What repositories need: the database, exclusive transactions and UUIDs. Call after initializeDatabase. */
export function createDataSource(): DataSource {
  const sqlite = connection;
  if (!sqlite) throw new Error("Database not initialized. Call initializeDatabase() first.");
  return {
    db: drizzle(sqlite) as Db,
    // A dedicated connection inside one exclusive transaction: no other query can interleave,
    // and any throw rolls everything back. Use for multi-row writes.
    exclusive: async (fn) => {
      let result!: Awaited<ReturnType<typeof fn>>;
      await sqlite.withExclusiveTransactionAsync(async (txn) => {
        result = await fn(drizzle(txn) as Db);
      });
      return result;
    },
    newId: randomUUID,
  };
}
