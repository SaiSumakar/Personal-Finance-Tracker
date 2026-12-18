// In-memory SQLite with the app's real migrations, for checks. Not a check itself (no "check-" prefix).
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/node-sqlite";

const migrations = new URL("../src/infrastructure/database/migrations/", import.meta.url);

export function createTestDataSource() {
  const client = new DatabaseSync(":memory:");
  client.exec("PRAGMA foreign_keys = ON;");
  for (const dir of readdirSync(migrations, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const sqlText = readFileSync(new URL(`${dir}/migration.sql`, migrations), "utf8");
    for (const statement of sqlText.split("--> statement-breakpoint")) {
      if (statement.trim()) client.exec(statement);
    }
  }

  const db = drizzle({ client });
  return {
    client,
    db,
    newId: randomUUID,
    // Like expo-sqlite's withExclusiveTransactionAsync, which opens a second connection where
    // foreign keys are off: no cascades, no FK errors. Code must not rely on them in here.
    exclusive: async (fn) => {
      client.exec("PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE");
      try {
        const result = await fn(db);
        client.exec("COMMIT");
        return result;
      } catch (error) {
        client.exec("ROLLBACK");
        throw error;
      } finally {
        client.exec("PRAGMA foreign_keys = ON");
      }
    },
  };
}
