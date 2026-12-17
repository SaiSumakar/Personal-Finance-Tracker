import { OVERALL_BUDGET_ID, type Budget } from "@/domain/entities/budget";
import type { BudgetRepository } from "@/domain/repositories/budget.repository";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import { budgetInputSchema } from "@/domain/schemas";

import { storage, ValidationError, validationErrorFrom } from "./errors";

export class BudgetService {
  private readonly budgets: BudgetRepository;
  private readonly categories: CategoryRepository;
  constructor(deps: { budgets: BudgetRepository; categories: CategoryRepository }) {
    this.budgets = deps.budgets;
    this.categories = deps.categories;
  }

  async list(): Promise<Budget[]> {
    return storage(() => this.budgets.list(), "Couldn't load your budgets.");
  }

  /**
   * Sets the monthly budget for a category (or overall, when `categoryId` is null).
   * A null amount removes it.
   */
  async set(categoryId: string | null, amount: number | null): Promise<void> {
    if (amount === null) {
      await storage(() => this.budgets.delete(categoryId ?? OVERALL_BUDGET_ID), "Couldn't remove the budget.");
      return;
    }
    const result = budgetInputSchema.safeParse({ categoryId, amount });
    if (!result.success) throw validationErrorFrom(result.error.issues);

    if (categoryId) {
      const category = await storage(() => this.categories.getById(categoryId), "Couldn't check the category.");
      if (!category) throw new ValidationError("That category no longer exists.");
      if (category.kind !== "expense") throw new ValidationError("Budgets are for expense categories.");
    }
    await storage(() => this.budgets.upsert(result.data), "Couldn't save the budget.");
  }
}
