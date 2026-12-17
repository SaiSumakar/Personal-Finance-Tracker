import { SettingsService } from "@/application/settings.service";
import { createDataSource, initializeDatabase } from "@/infrastructure/database/db";
import { SQLiteSettingsRepository } from "@/infrastructure/database/repositories/sqlite-settings.repository";
import { seedOnce } from "@/infrastructure/database/seed";

type Services = {
  settingsService: SettingsService;
};

let services: Services | null = null;

/** Opens and migrates the database, seeds first-launch data and wires services. Safe to retry. */
export async function initializeContainer(): Promise<void> {
  if (services) return;
  await initializeDatabase();
  const ds = createDataSource();
  await seedOnce(ds);
  services = {
    settingsService: new SettingsService(new SQLiteSettingsRepository(ds)),
  };
}

export function container(): Services {
  if (!services) throw new Error("Container not initialized. Call initializeContainer() first.");
  return services;
}
