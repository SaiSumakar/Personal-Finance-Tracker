import type { Account } from "@/domain/entities/account";
import type { AccountRepository } from "@/domain/repositories/account.repository";
import { accountInputSchema } from "@/domain/schemas";

import { ConflictError, NotFoundError, storage, validationErrorFrom } from "./errors";

export type AccountWithBalance = Account & { balance: number };

export class AccountService {
  private readonly accounts: AccountRepository;
  constructor(accounts: AccountRepository) {
    this.accounts = accounts;
  }

  async list(options: { includeArchived?: boolean } = {}): Promise<AccountWithBalance[]> {
    const [accounts, balances] = await storage(
      () => Promise.all([this.accounts.list(options), this.accounts.balances()]),
      "Couldn't load your accounts.",
    );
    const byId = new Map(balances.map((b) => [b.accountId, b.balance]));
    return accounts.map((account) => ({ ...account, balance: byId.get(account.id) ?? account.openingBalance }));
  }

  async get(id: string): Promise<Account> {
    const account = await storage(() => this.accounts.getById(id), "Couldn't load the account.");
    if (!account) throw new NotFoundError("That account no longer exists.");
    return account;
  }

  async create(raw: unknown): Promise<Account> {
    const input = this.parse(raw);
    return storage(() => this.accounts.create(input), "Couldn't save the account.", `You already have an account named ${input.name}.`);
  }

  async update(id: string, raw: unknown): Promise<Account> {
    const input = this.parse(raw);
    const updated = await storage(
      () => this.accounts.update(id, input),
      "Couldn't save the account.",
      `You already have an account named ${input.name}.`,
    );
    if (!updated) throw new NotFoundError("That account no longer exists.");
    return updated;
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    if (archived) await this.ensureAnotherActive(id, "archive");
    await storage(() => this.accounts.setArchived(id, archived), "Couldn't update the account.");
  }

  /** Only unused accounts can be deleted; history stays intact by archiving instead. */
  async delete(id: string): Promise<void> {
    if (await storage(() => this.accounts.hasTransactions(id), "Couldn't check the account.")) {
      throw new ConflictError("This account has transactions. Archive it instead to keep your history.");
    }
    await this.ensureAnotherActive(id, "delete");
    await storage(() => this.accounts.delete(id), "Couldn't delete the account.");
  }

  async canDelete(id: string): Promise<boolean> {
    return !(await storage(() => this.accounts.hasTransactions(id), "Couldn't check the account."));
  }

  private parse(raw: unknown) {
    const result = accountInputSchema.safeParse(raw);
    if (!result.success) throw validationErrorFrom(result.error.issues);
    return result.data;
  }

  /** Quick entry always needs somewhere to put money. */
  private async ensureAnotherActive(id: string, action: "archive" | "delete"): Promise<void> {
    const active = await storage(() => this.accounts.list(), "Couldn't load your accounts.");
    if (!active.some((account) => account.id !== id)) {
      throw new ConflictError(`Add another account before you ${action} this one.`);
    }
  }
}
