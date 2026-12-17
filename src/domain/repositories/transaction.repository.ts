import type { Transaction, TransactionFilter } from "../entities/transaction";
import type { TransactionInput } from "../schemas";

export interface TransactionRepository {
  /** `id` is passed back in only to restore a deleted transaction (Undo). */
  create(input: TransactionInput, id?: string): Promise<Transaction>;
  update(id: string, input: TransactionInput): Promise<Transaction | null>;
  getById(id: string): Promise<Transaction | null>;
  /** Returns the deleted row so the caller can offer Undo. */
  delete(id: string): Promise<Transaction | null>;
  /** Newest first. */
  list(filter?: TransactionFilter): Promise<Transaction[]>;
  /** Date of the earliest transaction, or null when there are none. */
  oldestDate(): Promise<string | null>;
}
