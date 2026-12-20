import { splitByMonth, UNRECORDED_ID } from "@/domain/catch-up";
import { addDays, type LocalDay } from "@/domain/dates";
import type { Transaction, TransactionFilter } from "@/domain/entities/transaction";
import type { HistoryItem } from "@/domain/quick-entry";
import type { AccountRepository } from "@/domain/repositories/account.repository";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { TransactionRepository } from "@/domain/repositories/transaction.repository";
import { transactionInputSchema, type TransactionInput } from "@/domain/schemas";

import { ConflictError, fieldError, NotFoundError, parseInput, storage, ValidationError } from "./errors";

/** How far back quick entry looks to rank categories and accounts. */
export const HISTORY_DAYS = 60;

/** What `takeFromUnrecorded` did, for Undo. */
export type Taken = { added: Transaction[]; original: Transaction; left: number };

const inputOf = ({ id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...input }: Transaction): TransactionInput => input;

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
    const input = parseInput(transactionInputSchema, raw);
    await this.checkReferences(input, null);
    return storage(() => this.transactions.create(input), "Couldn't save the transaction.");
  }

  /** Saves a whole list at once: every entry is checked first, then all are stored or none. */
  async createAll(raws: unknown[]): Promise<Transaction[]> {
    const inputs = raws.map((raw) => parseInput(transactionInputSchema, raw));
    for (const input of inputs) await this.checkReferences(input, null);
    return storage(() => this.transactions.apply({ add: inputs.map((input) => ({ input })) }), "Couldn't save these. Nothing was added.");
  }

  /** Undo for a list saved together. */
  async deleteAll(ids: string[]): Promise<void> {
    await storage(() => this.transactions.apply({ remove: ids, add: [] }), "Couldn't undo that.");
  }

  /**
   * Money a balance check found missing that nobody can place: an expense in Unrecorded for the
   * missed days, so the balance and the months' totals are right again.
   */
  async recordUnrecorded(leftovers: { accountId: string; amount: number }[], first: LocalDay, last: LocalDay, startDay: number): Promise<Transaction[]> {
    await this.ensureUnrecorded();
    return this.createAll(
      leftovers.flatMap(({ accountId, amount }) =>
        splitByMonth(amount, first, last, startDay).map((part) => ({ type: "expense", accountId, categoryId: UNRECORDED_ID, ...part })),
      ),
    );
  }

  /** Unrecorded money not sorted out yet, newest first. */
  async unrecorded(): Promise<Transaction[]> {
    return this.list({ categoryIds: [UNRECORDED_ID] });
  }

  /**
   * Saves a remembered expense and takes its amount off unrecorded entry `id`, which goes away at
   * zero. The account's balance doesn't change. More than what is left is refused, unless `allowMore`
   * (then only what is left comes off).
   */
  async takeFromUnrecorded(id: string, raw: unknown, allowMore = false): Promise<Taken> {
    const original = await this.get(id);
    if (original.categoryId !== UNRECORDED_ID) throw new ConflictError("That amount is already sorted out.");
    const input = parseInput(transactionInputSchema, raw);
    if (input.type !== "expense" || input.accountId !== original.accountId) {
      throw new ValidationError("This has to be an expense from the same account.");
    }
    if (input.categoryId === UNRECORDED_ID) throw fieldError("categoryId", "Pick a category.");
    if (input.amount > original.amount && !allowMore) throw fieldError("amount", "That's more than what is left.");
    await this.checkReferences(input, original);

    const left = Math.max(0, original.amount - input.amount);
    const rest = left > 0 ? [{ input: { ...inputOf(original), amount: left }, id, createdAt: original.createdAt }] : [];
    const added = await storage(() => this.transactions.apply({ remove: [id], add: [{ input }, ...rest] }), "Couldn't save the transaction.");
    return { added: added.slice(0, 1), original, left };
  }

  /** Undo for takeFromUnrecorded. */
  async undoTake({ added, original }: Taken): Promise<void> {
    await storage(
      () =>
        this.transactions.apply({
          remove: [original.id, ...added.map((t) => t.id)],
          add: [{ input: inputOf(original), id: original.id, createdAt: original.createdAt }],
        }),
      "Couldn't undo that.",
    );
  }

  async update(id: string, raw: unknown): Promise<Transaction> {
    const existing = await this.get(id);
    const input = parseInput(transactionInputSchema, raw);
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
    return storage(() => this.transactions.create(inputOf(transaction), transaction.id), "Couldn't restore the transaction.");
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

  private async ensureUnrecorded(): Promise<void> {
    const existing = await storage(() => this.categories.getById(UNRECORDED_ID), "Couldn't check the category.");
    if (existing?.archivedAt) await storage(() => this.categories.setArchived(UNRECORDED_ID, false), "Couldn't update the category.");
    if (existing) return;
    const taken = (await storage(() => this.categories.list({ kind: "expense", includeArchived: true }), "Couldn't check the category.")).some(
      (c) => c.name.toLowerCase() === "unrecorded",
    );
    // Stone: the palette's grey, for money without a place.
    const input = { name: taken ? "Unrecorded money" : "Unrecorded", kind: "expense", colorIndex: 6 } as const;
    await storage(() => this.categories.create(input, UNRECORDED_ID), "Couldn't add the Unrecorded category.");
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
      if (!account) throw fieldError(field, "That account no longer exists.");
      if (account.archivedAt && id !== previous) throw fieldError(field, `${account.name} is archived.`);
    }

    if (!input.categoryId) return;
    const categoryId = input.categoryId;
    const category = await storage(() => this.categories.getById(categoryId), "Couldn't check the category.");
    if (!category) throw fieldError("categoryId", "That category no longer exists.");
    if (category.kind !== input.type) throw fieldError("categoryId", `${category.name} is an ${category.kind} category.`);
    if (category.archivedAt && categoryId !== existing?.categoryId) throw fieldError("categoryId", `${category.name} is archived.`);
  }
}
