import type { LocalDay } from "../dates";
import type { RepeatingPayment } from "../entities/repeating";
import type { Transaction } from "../entities/transaction";
import type { RepeatingInput, TransactionInput } from "../schemas";

/** Moves a payment past a date, optionally recording it as paid. */
export type Settlement = {
  id: string;
  /** `nextDue` as last read: if it moved since (a double tap), nothing is written. */
  from: LocalDay;
  to: LocalDay;
  transaction?: TransactionInput;
  /** A new usual amount. */
  amount?: number;
};

export interface RepeatingRepository {
  /** Soonest first, paused ones included. */
  list(): Promise<RepeatingPayment[]>;
  getById(id: string): Promise<RepeatingPayment | null>;
  /** With `transaction`, the first payment is saved too: both or neither. */
  create(input: RepeatingInput & { nextDue: LocalDay }, transaction?: TransactionInput): Promise<{ payment: RepeatingPayment; transaction: Transaction | null }>;
  update(id: string, input: Partial<RepeatingInput & Pick<RepeatingPayment, "nextDue" | "pausedAt">>): Promise<RepeatingPayment | null>;
  /** All or nothing. Null when the payment is gone or no longer at `from`. */
  settle(settlement: Settlement): Promise<{ transaction: Transaction | null } | null>;
  /** Undo for settle: puts the date and amount back and removes the recorded transaction. */
  unsettle(before: Pick<RepeatingPayment, "id" | "nextDue" | "amount">, transactionId: string | null): Promise<void>;
  /** Past transactions stay, except `transactionIds` (Undo for create). */
  delete(id: string, transactionIds?: string[]): Promise<void>;
}
