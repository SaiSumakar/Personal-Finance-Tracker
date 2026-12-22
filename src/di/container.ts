import { AccountService } from "@/application/account.service";
import { BackupService } from "@/application/backup.service";
import { BudgetService } from "@/application/budget.service";
import { CategoryService } from "@/application/category.service";
import { RepeatingService } from "@/application/repeating.service";
import { SettingsService } from "@/application/settings.service";
import { TransactionService } from "@/application/transaction.service";
import { createDataSource, initializeDatabase } from "@/infrastructure/database/db";
import { SQLiteAccountRepository } from "@/infrastructure/database/repositories/sqlite-account.repository";
import { SQLiteBackupRepository } from "@/infrastructure/database/repositories/sqlite-backup.repository";
import { SQLiteBudgetRepository } from "@/infrastructure/database/repositories/sqlite-budget.repository";
import { SQLiteCategoryRepository } from "@/infrastructure/database/repositories/sqlite-category.repository";
import { SQLiteRepeatingRepository } from "@/infrastructure/database/repositories/sqlite-repeating.repository";
import { SQLiteSettingsRepository } from "@/infrastructure/database/repositories/sqlite-settings.repository";
import { SQLiteTransactionRepository } from "@/infrastructure/database/repositories/sqlite-transaction.repository";
import { linkPastOnce } from "@/infrastructure/database/link-past";
import { seedOnce } from "@/infrastructure/database/seed";

type Services = {
  accountService: AccountService;
  backupService: BackupService;
  budgetService: BudgetService;
  categoryService: CategoryService;
  repeatingService: RepeatingService;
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
  await linkPastOnce(ds);
  const accounts = new SQLiteAccountRepository(ds);
  const categories = new SQLiteCategoryRepository(ds);
  const transactions = new SQLiteTransactionRepository(ds);
  const repeating = new SQLiteRepeatingRepository(ds);
  services = {
    accountService: new AccountService(accounts),
    backupService: new BackupService(new SQLiteBackupRepository(ds)),
    budgetService: new BudgetService({ budgets: new SQLiteBudgetRepository(ds), categories }),
    categoryService: new CategoryService(categories, new SQLiteBudgetRepository(ds)),
    repeatingService: new RepeatingService({ repeating, transactions, accounts, categories }),
    settingsService: new SettingsService(new SQLiteSettingsRepository(ds)),
    transactionService: new TransactionService({ transactions, accounts, categories, repeating }),
  };
  // What was deleted more than a day ago goes for good. The app doesn't wait for it, and a failure only leaves it to the next launch.
  void services.transactionService.purgeDeleted().catch(() => 0);
}

export function container(): Services {
  if (!services) throw new Error("Container not initialized. Call initializeContainer() first.");
  return services;
}
