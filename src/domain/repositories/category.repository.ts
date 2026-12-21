import type { Category, CategoryKind } from "../entities/category";
import type { CategoryInput } from "../schemas";

export interface CategoryRepository {
  list(options?: { kind?: CategoryKind; includeArchived?: boolean }): Promise<Category[]>;
  getById(id: string): Promise<Category | null>;
  /** `id` only for a category the app itself relies on (Unrecorded). */
  create(input: CategoryInput, id?: string): Promise<Category>;
  update(id: string, input: CategoryInput): Promise<Category | null>;
  setArchived(id: string, archived: boolean): Promise<void>;
  /** Only for categories with no transactions. */
  delete(id: string): Promise<void>;
  hasTransactions(id: string): Promise<boolean>;
  hasRepeating(id: string): Promise<boolean>;
  /** Moves every transaction and repeating payment from `fromId` to `intoId`, then deletes `fromId` (and its budget), atomically. */
  merge(fromId: string, intoId: string): Promise<void>;
}
