import { addDays, type LocalDay } from "@/domain/dates";
import type { Transaction, TransactionFilter } from "@/domain/entities/transaction";
import type { HistoryItem } from "@/domain/quick-entry";
import type { AccountRepository } from "@/domain/repositories/account.repository";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { TransactionRepository } from "@/domain/repositories/transaction.repository";
import { transactionInputSchema, type TransactionInput } from "@/domain/schemas";

import { NotFoundError, storage, ValidationError, validationErrorFrom } from "./errors";

/** How far back quick entry looks to rank categories and accounts. */
const HISTORY_DAYS = 60;

export class TransactionService {
  private readonly transactions: TransactionRepository;
  private readonly accounts: AccountRepository;
  private readonly categories: CategoryRepository;

  constructor(deps: { transactions: TransactionRepository; accounts: AccountRepository; categories: CategoryRepository }) {
    this.transactions = deps.transactions;
    this.accounts = deps.accounts;
    this.categories = deps.categories;
  }

  async create(raw: unknown): Promise<Transaction> {
    const input = this.parse(raw);
    await this.checkReferences(input, null);
    return storage(() => this.transactions.create(input), "Couldn't save the transaction.");
  }

  async update(id: string, raw: unknown): Promise<Transaction> {
    const existing = await this.get(id);
    const input = this.parse(raw);
    await this.checkReferences(input, existing);
    const updated = await storage(() => this.transactions.update(id, input), "Couldn't save the transaction.");
    if (!updated) throw new NotFoundError("That transaction no longer exists.");
    return updated;
  }

  /** Deletes and returns the transaction, so the caller can offer Undo. */
  async delete(id: string): Promise<Transaction> {
    const deleted = await storage(() => this.transactions.delete(id), "Couldn't delete the transaction.");
    if (!deleted) throw new NotFoundError("That transaction no longer exists.");
    return deleted;
  }

  /** Undo for delete: puts the same transaction (same id) back. */
  async restore(transaction: Transaction): Promise<Transaction> {
    const { id, createdAt: _createdAt, updatedAt: _updatedAt, ...input } = transaction;
    return storage(() => this.transactions.create(input, id), "Couldn't restore the transaction.");
  }

  async get(id: string): Promise<Transaction> {
    const found = await storage(() => this.transactions.getById(id), "Couldn't load the transaction.");
    if (!found) throw new NotFoundError("That transaction no longer exists.");
    return found;
  }

  async list(filter: TransactionFilter = {}): Promise<Transaction[]> {
    return storage(() => this.transactions.list(filter), "Couldn't load your transactions.");
  }

  /** Recent transactions for quick-entry suggestions, newest first. */
  async history(today: LocalDay): Promise<HistoryItem[]> {
    return this.list({ range: { start: addDays(today, -HISTORY_DAYS), end: addDays(today, 1) } });
  }

  async oldestDate(): Promise<LocalDay | null> {
    return storage(() => this.transactions.oldestDate(), "Couldn't load your transactions.");
  }

  private parse(raw: unknown): TransactionInput {
    const result = transactionInputSchema.safeParse(raw);
    if (!result.success) throw validationErrorFrom(result.error.issues);
    return result.data;
  }

  /**
   * Accounts and category must exist; new entries can't use archived ones (an edit may keep the
   * archived account or category it already had); the category kind must match the type.
   */
  private async checkReferences(input: TransactionInput, existing: Transaction | null): Promise<void> {
    const accountIds = [
      ["accountId", input.accountId, existing?.accountId],
      ["toAccountId", input.toAccountId, existing?.toAccountId],
    ] as const;
    for (const [field, id, previous] of accountIds) {
      if (!id) continue;
      const account = await storage(() => this.accounts.getById(id), "Couldn't check the account.");
      if (!account) throw new ValidationError("That account no longer exists.", { [field]: "That account no longer exists." });
      if (account.archivedAt && id !== previous) {
        throw new ValidationError(`${account.name} is archived.`, { [field]: `${account.name} is archived.` });
      }
    }

    if (!input.categoryId) return;
    const categoryId = input.categoryId;
    const category = await storage(() => this.categories.getById(categoryId), "Couldn't check the category.");
    if (!category) throw new ValidationError("That category no longer exists.", { categoryId: "That category no longer exists." });
    if (category.kind !== input.type) {
      const message = `${category.name} is an ${category.kind} category.`;
      throw new ValidationError(message, { categoryId: message });
    }
    if (category.archivedAt && categoryId !== existing?.categoryId) {
      throw new ValidationError(`${category.name} is archived.`, { categoryId: `${category.name} is archived.` });
    }
  }
}
