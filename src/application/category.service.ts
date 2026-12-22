import { UNRECORDED_ID } from "@/domain/catch-up";
import type { Category, CategoryKind } from "@/domain/entities/category";
import type { BudgetRepository } from "@/domain/repositories/budget.repository";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import { categoryInputSchema } from "@/domain/schemas";

import { ConflictError, NotFoundError, parseInput, storage, ValidationError } from "./errors";

// The balance check files money it can't place here, and finds it again by id.
const UNRECORDED_STAYS = "The balance check keeps money you couldn't place in this category, so it can't be archived, merged or deleted.";

export class CategoryService {
  private readonly categories: CategoryRepository;
  private readonly budgets: BudgetRepository;
  constructor(categories: CategoryRepository, budgets: BudgetRepository) {
    this.categories = categories;
    this.budgets = budgets;
  }

  async list(options: { kind?: CategoryKind; includeArchived?: boolean } = {}): Promise<Category[]> {
    return storage(() => this.categories.list(options), "Couldn't load your categories.");
  }

  async get(id: string): Promise<Category> {
    const category = await storage(() => this.categories.getById(id), "Couldn't load the category.");
    if (!category) throw new NotFoundError("That category no longer exists.");
    return category;
  }

  async create(raw: unknown): Promise<Category> {
    const input = parseInput(categoryInputSchema, raw);
    return storage(
      () => this.categories.create(input),
      "Couldn't save the category.",
      `You already have a ${input.kind} category named ${input.name}.`,
    );
  }

  async update(id: string, raw: unknown): Promise<Category> {
    const input = parseInput(categoryInputSchema, raw);
    const existing = await this.get(id);
    if (id === UNRECORDED_ID && input.kind !== "expense") {
      throw new ConflictError(`${existing.name} holds money you couldn't place, so it has to stay an expense category.`);
    }
    if (input.kind !== existing.kind && (await this.inUse(id))) {
      throw new ConflictError(`${existing.name} already has ${existing.kind} entries, so it has to stay an ${existing.kind} category.`);
    }
    // Budgets are for expense categories; silently dropping one would lose the person's setting.
    if (input.kind !== existing.kind && (await storage(() => this.budgets.list(), "Couldn't check the category.")).some((b) => b.categoryId === id)) {
      throw new ConflictError(`${existing.name} has a budget, and budgets are for expense categories. Remove the budget first.`);
    }
    const updated = await storage(
      () => this.categories.update(id, input),
      "Couldn't save the category.",
      `You already have a ${input.kind} category named ${input.name}.`,
    );
    if (!updated) throw new NotFoundError("That category no longer exists.");
    return updated;
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    if (archived && id === UNRECORDED_ID) throw new ConflictError(UNRECORDED_STAYS);
    await storage(() => this.categories.setArchived(id, archived), "Couldn't update the category.");
  }

  async delete(id: string): Promise<void> {
    if (id === UNRECORDED_ID) throw new ConflictError(UNRECORDED_STAYS);
    if (await this.inUse(id)) {
      throw new ConflictError("This category has transactions or repeating payments. Merge it into another category, or archive it.");
    }
    await storage(() => this.categories.delete(id), "Couldn't delete the category.");
  }

  async canDelete(id: string): Promise<boolean> {
    return id !== UNRECORDED_ID && !(await this.inUse(id));
  }

  /** What uses the category: what a merge would move, and why it can't be deleted. */
  async usage(id: string): Promise<{ transactions: number; repeating: number }> {
    return storage(() => this.categories.usage(id), "Couldn't check the category.");
  }

  /** Moves every transaction and repeating payment of `fromId` into `intoId` and removes `fromId`. */
  async merge(fromId: string, intoId: string): Promise<void> {
    if (fromId === intoId) throw new ValidationError("Pick a different category to merge into.");
    if (fromId === UNRECORDED_ID) throw new ConflictError(UNRECORDED_STAYS);
    if (intoId === UNRECORDED_ID) throw new ValidationError("Nothing can be merged into Unrecorded.");
    const [from, into] = await Promise.all([this.get(fromId), this.get(intoId)]);
    if (from.kind !== into.kind) throw new ValidationError(`${into.name} is an ${into.kind} category; pick an ${from.kind} one.`);
    await storage(() => this.categories.merge(fromId, intoId), "Couldn't merge the categories.");
  }

  private async inUse(id: string): Promise<boolean> {
    const { transactions, repeating } = await this.usage(id);
    return transactions + repeating > 0;
  }
}
