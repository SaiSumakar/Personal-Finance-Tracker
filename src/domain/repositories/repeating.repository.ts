import type { LocalDay } from "../dates";
import type { RepeatingPayment } from "../entities/repeating";
import type { Transaction } from "../entities/transaction";
import type { Link } from "../repeating";
import type { RepeatingInput, TransactionInput } from "../schemas";

export interface RepeatingRepository {
  /** Soonest first, paused ones included. */
  list(): Promise<RepeatingPayment[]>;
  getById(id: string): Promise<RepeatingPayment | null>;
  /** Every date that is paid. */
  links(): Promise<Link[]>;
  /** Its last `limit` transactions, newest first: linked to it, or from before it was tracked and under its name. */
  past(payment: RepeatingPayment, limit: number): Promise<Transaction[]>;
  /** With `first`, a payment for `start` is saved too: both or neither. */
  create(input: RepeatingInput & { nextDue: LocalDay }, first?: TransactionInput): Promise<{ payment: RepeatingPayment; transaction: Transaction | null }>;
  update(id: string, input: Partial<RepeatingInput & Pick<RepeatingPayment, "nextDue" | "pausedAt">>): Promise<RepeatingPayment | null>;
  /** Pays one date: with a new transaction, or with one that exists (its id). `amount` becomes the usual one. All or nothing; null when that one already pays something. */
  pay(link: Link, by: TransactionInput | string, amount?: number): Promise<Transaction | null>;
  /** Undo for pay: removes the new transaction (or only its link) and puts the usual amount back. */
  undoPay(before: Pick<RepeatingPayment, "id" | "amount">, transactionId: string, added: boolean): Promise<void>;
  /** Stores links for existing transactions. */
  link(links: (Link & { id: string })[]): Promise<void>;
  /** Past transactions stay, except `transactionIds` (Undo for create). */
  delete(id: string, transactionIds?: string[]): Promise<void>;
}
