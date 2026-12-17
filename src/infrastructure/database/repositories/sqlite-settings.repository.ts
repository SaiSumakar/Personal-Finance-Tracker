import type { SettingsRepository } from "@/domain/repositories/settings.repository";

import type { DataSource } from "../data-source";
import { settings } from "../schema";

export class SQLiteSettingsRepository implements SettingsRepository {
  private readonly ds: DataSource;
  constructor(ds: DataSource) {
    this.ds = ds;
  }

  async getAll(): Promise<Record<string, string | null>> {
    const rows = await this.ds.db.select().from(settings);
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  }

  async set(entries: Record<string, string | null>): Promise<void> {
    await this.ds.exclusive(async (tx) => {
      for (const [key, value] of Object.entries(entries)) {
        await tx
          .insert(settings)
          .values({ key, value })
          .onConflictDoUpdate({ target: settings.key, set: { value } });
      }
    });
  }
}
