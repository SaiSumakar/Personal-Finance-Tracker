import { AccountService } from "@/application/account.service";
import { CategoryService } from "@/application/category.service";
import { SettingsService } from "@/application/settings.service";
import { TransactionService } from "@/application/transaction.service";
import { createDataSource, initializeDatabase } from "@/infrastructure/database/db";
import { SQLiteAccountRepository } from "@/infrastructure/database/repositories/sqlite-account.repository";
import { SQLiteCategoryRepository } from "@/infrastructure/database/repositories/sqlite-category.repository";
import { SQLiteSettingsRepository } from "@/infrastructure/database/repositories/sqlite-settings.repository";
import { SQLiteTransactionRepository } from "@/infrastructure/database/repositories/sqlite-transaction.repository";
import { seedOnce } from "@/infrastructure/database/seed";

type Services = {
  accountService: AccountService;
  categoryService: CategoryService;
  settingsService: SettingsService;
  transactionService: TransactionService;
};

let services: Services | null = null;

/** Opens and migrates the database, seeds first-launch data and wires services. Safe to retry. */
export async function initializeContainer(): Promise<void> {
  if (services) return;
  await initializeDatabase();
  const ds = createDataSource();
  await seedOnce(ds);
  const accounts = new SQLiteAccountRepository(ds);
  const categories = new SQLiteCategoryRepository(ds);
  const transactions = new SQLiteTransactionRepository(ds);
  services = {
    accountService: new AccountService(accounts),
    categoryService: new CategoryService(categories),
    settingsService: new SettingsService(new SQLiteSettingsRepository(ds)),
    transactionService: new TransactionService({ transactions, accounts, categories }),
  };
}

export function container(): Services {
  if (!services) throw new Error("Container not initialized. Call initializeContainer() first.");
  return services;
}
