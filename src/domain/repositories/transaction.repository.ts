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
  create(input: NewTransaction): Promise<Transaction>;
  update(id: string, input: NewTransaction): Promise<Transaction | null>;
  getById(id: string): Promise<Transaction | null>;
  /** Moves it to the trash (kept a day for Undo) and returns it; null when there is no such live row. */
  delete(id: string): Promise<Transaction | null>;
  /** Undo for delete: takes it out of the trash, same id and createdAt. `unlink`: its repeating date was paid meanwhile. */
  restore(id: string, unlink: boolean): Promise<Transaction | null>;
  /** Removes for good what was deleted before `before`; returns how many. */
  purgeDeleted(before: Date): Promise<number>;
  /** Returns the added rows, in order. */
  apply(changes: TransactionChanges): Promise<Transaction[]>;
  /** Newest first. */
  list(filter?: TransactionFilter): Promise<Transaction[]>;
  /** Date of the earliest transaction, or null when there are none. */
  oldestDate(): Promise<string | null>;
  /** When the earliest live transaction was entered (not dated): roughly when the app was first used. Null when there are none. */
  firstEntered(): Promise<Date | null>;
}
