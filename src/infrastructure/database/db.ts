import { randomUUID } from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { drizzle, type ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite";
import { migrate } from "drizzle-orm/expo-sqlite/migrator";

import type { DataSource } from "./data-source";
import migrations from "./migrations/migrations";

// New file name: the v1 app's finance.db stays untouched for the one-time legacy import.
export const DATABASE_NAME = "trace.db";

export type Database = ExpoSQLiteDatabase & { $client: SQLite.SQLiteDatabase };

let sqlite: SQLite.SQLiteDatabase | null = null;
let db: Database | null = null;
let initializationPromise: Promise<Database> | null = null;

/** Opens the database, sets PRAGMAs and applies pending migrations. Safe to call repeatedly. */
export function initializeDatabase(): Promise<Database> {
  if (db) return Promise.resolve(db);

  initializationPromise ??= (async () => {
    const connection = await SQLite.openDatabaseAsync(DATABASE_NAME);

    await connection.execAsync(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;
    `);

    const database = drizzle(connection);
    await migrate(database, migrations);
    // Earlier category merges could leave a budget behind for a deleted category, which made
    // backups unrestorable. Cheap to repeat; a no-op once clean.
    await connection.execAsync(
      "DELETE FROM budgets WHERE category_id IS NOT NULL AND category_id NOT IN (SELECT id FROM categories);",
    );

    sqlite = connection;
    db = database;
    return database;
  })().catch((error: unknown) => {
    // Allow "Try again" from the error screen to start over.
    initializationPromise = null;
    throw error;
  });

  return initializationPromise;
}

export function getDatabase(): Database {
  if (!db) {
    throw new Error("Database not initialized. Call initializeDatabase() first.");
  }
  return db;
}

/**
 * Runs `fn` on a dedicated connection inside one exclusive transaction: no other
 * query can interleave, and any throw rolls everything back. Use for multi-row writes.
 */
export function withExclusiveTransaction<T>(fn: (tx: Database) => Promise<T>): Promise<T> {
  if (!sqlite) {
    throw new Error("Database not initialized. Call initializeDatabase() first.");
  }

  let result: T;
  return sqlite
    .withExclusiveTransactionAsync(async (txn) => {
      result = await fn(drizzle(txn) as Database);
    })
    .then(() => result);
}

/** What repositories need: the database, exclusive transactions and UUIDs. */
export function createDataSource(): DataSource {
  return {
    db: getDatabase(),
    exclusive: (fn) => withExclusiveTransaction(fn),
    newId: randomUUID,
  };
}
