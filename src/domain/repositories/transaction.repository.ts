import type { Transaction, TransactionFilter } from "../entities/transaction";
import type { TransactionInput } from "../schemas";

/** An input with the repeating payment and date it pays. */
export type NewTransaction = TransactionInput & { repeatingId?: string | null; repeatingDue?: string | null };

/** Several changes that land together or not at all; removals run first. */
export type TransactionChanges = {
  remove?: string[];
  add: { input: NewTransaction; id?: string; createdAt?: Date }[];
};

export interface TransactionRepository {
  /** `id` is passed back in only to restore a deleted transaction (Undo). */
  create(input: NewTransaction, id?: string): Promise<Transaction>;
  update(id: string, input: NewTransaction): Promise<Transaction | null>;
  getById(id: string): Promise<Transaction | null>;
  /** Returns the deleted row so the caller can offer Undo. */
  delete(id: string): Promise<Transaction | null>;
  /** Returns the added rows, in order. */
  apply(changes: TransactionChanges): Promise<Transaction[]>;
  /** Newest first. */
  list(filter?: TransactionFilter): Promise<Transaction[]>;
  /** Date of the earliest transaction, or null when there are none. */
  oldestDate(): Promise<string | null>;
}
