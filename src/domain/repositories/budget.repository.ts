import type { Budget } from "../entities/budget";
import type { BudgetInput } from "../schemas";

export interface BudgetRepository {
  list(): Promise<Budget[]>;
  /** One budget per category (null = overall); setting it again replaces the amount. */
  upsert(input: BudgetInput): Promise<Budget>;
  delete(id: string): Promise<void>;
}
