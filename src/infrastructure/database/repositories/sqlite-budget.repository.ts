import { eq } from "drizzle-orm";

import { OVERALL_BUDGET_ID, type Budget } from "@/domain/entities/budget";
import type { BudgetRepository } from "@/domain/repositories/budget.repository";
import type { BudgetInput } from "@/domain/schemas";

import type { DataSource } from "../data-source";
import { budgets } from "../schema";

export class SQLiteBudgetRepository implements BudgetRepository {
  private readonly ds: DataSource;
  constructor(ds: DataSource) {
    this.ds = ds;
  }

  async list(): Promise<Budget[]> {
    return this.ds.db.select().from(budgets);
  }

  async upsert(input: BudgetInput): Promise<Budget> {
    // The id is derived from the category, so setting a budget twice replaces it.
    const rows = await this.ds.db
      .insert(budgets)
      .values({ id: input.categoryId ?? OVERALL_BUDGET_ID, ...input })
      .onConflictDoUpdate({ target: budgets.id, set: { amount: input.amount } })
      .returning();
    return rows[0];
  }

  async delete(id: string): Promise<void> {
    await this.ds.db.delete(budgets).where(eq(budgets.id, id));
  }
}
