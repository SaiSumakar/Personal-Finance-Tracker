import { addDays, type LocalDay } from "@/domain/dates";
import type { RepeatingPayment } from "@/domain/entities/repeating";
import type { Transaction } from "@/domain/entities/transaction";
import { comingUp, MAX_EARLY_DAYS, nextAfter, resumeFrom, type Due } from "@/domain/repeating";
import type { AccountRepository } from "@/domain/repositories/account.repository";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { RepeatingRepository } from "@/domain/repositories/repeating.repository";
import type { TransactionRepository } from "@/domain/repositories/transaction.repository";
import { repeatingInputSchema, transactionInputSchema, type RepeatingInput, type TransactionInput } from "@/domain/schemas";

import { ConflictError, NotFoundError, parseInput, storage } from "./errors";
import { checkReferences } from "./references";

/** What `pay` or `skip` did, for Undo. */
export type Settled = { before: RepeatingPayment; transaction: Transaction | null; next: LocalDay };

type Repositories = {
  repeating: RepeatingRepository;
  transactions: TransactionRepository;
  accounts: AccountRepository;
  categories: CategoryRepository;
};

export class RepeatingService {
  private readonly repositories: Repositories;
  constructor(repositories: Repositories) {
    this.repositories = repositories;
  }

  /** Every repeating payment, paused ones included. */
  async list(): Promise<RepeatingPayment[]> {
    return storage(() => this.repositories.repeating.list(), "Couldn't load your repeating payments.");
  }

  async get(id: string): Promise<RepeatingPayment> {
    const found = await storage(() => this.repositories.repeating.getById(id), "Couldn't load the repeating payment.");
    if (!found) throw new NotFoundError("That repeating payment no longer exists.");
    return found;
  }

  /** What is due, late, or comes up in the next 30 days. */
  async comingUp(today: LocalDay): Promise<{ items: Due[]; toPay: number }> {
    const active = (await this.list()).filter((p) => !p.pausedAt);
    if (active.length === 0) return { items: [], toPay: 0 };
    const oldest = active.reduce((min, p) => (p.nextDue < min ? p.nextDue : min), today);
    const range = { start: addDays(oldest, -MAX_EARLY_DAYS), end: addDays(today, 1) };
    const logged = await storage(() => this.repositories.transactions.list({ range }), "Couldn't load your transactions.");
    return comingUp(active, logged, today);
  }

  /** Starts on `start`, which is the first date to pay. */
  async create(raw: unknown): Promise<RepeatingPayment> {
    const input = parseInput(repeatingInputSchema, raw);
    await checkReferences(this.repositories, input, null);
    const { payment } = await storage(() => this.repositories.repeating.create({ ...input, nextDue: input.start }), "Couldn't save the repeating payment.");
    return payment;
  }

  /** `start` was already paid: continues from the date after it. With `record`, that first payment is saved too. */
  async createPaid(raw: unknown, record: boolean): Promise<{ payment: RepeatingPayment; transaction: Transaction | null }> {
    const input = parseInput(repeatingInputSchema, raw);
    await checkReferences(this.repositories, input, null);
    const first = record ? transactionOf(input, input.start) : undefined;
    return storage(
      () => this.repositories.repeating.create({ ...input, nextDue: nextAfter(input, input.start) }, first),
      "Couldn't save the repeating payment.",
    );
  }

  /** Changing how it repeats makes `start` the next date to pay; anything else keeps the dates. */
  async update(id: string, raw: unknown): Promise<RepeatingPayment> {
    const existing = await this.get(id);
    const input = parseInput(repeatingInputSchema, raw);
    await checkReferences(this.repositories, input, existing);
    const moved = input.unit !== existing.unit || input.every !== existing.every || input.start !== existing.start;
    return this.save(id, { ...input, nextDue: moved ? input.start : existing.nextDue });
  }

  async setPaused(id: string, paused: boolean, today: LocalDay): Promise<RepeatingPayment> {
    const existing = await this.get(id);
    return this.save(id, paused ? { pausedAt: new Date() } : { pausedAt: null, nextDue: resumeFrom(existing, today) });
  }

  /**
   * Records the payment for `due` (its oldest open date) and moves on to the next one.
   * `amount` and `accountId` change this payment only, unless `keepAmount`.
   */
  async pay(
    id: string,
    due: LocalDay,
    { date, amount, accountId, keepAmount = false }: { date: LocalDay; amount?: number; accountId?: string; keepAmount?: boolean },
  ): Promise<Settled> {
    const before = await this.get(id);
    const payment = { ...before, amount: amount ?? before.amount, accountId: accountId ?? before.accountId };
    const transaction = transactionOf(payment, date);
    await checkReferences(this.repositories, transaction, null);
    return this.settle(before, due, transaction, keepAmount ? transaction.amount : undefined);
  }

  /** Moves past `due` without recording anything. */
  async skip(id: string, due: LocalDay): Promise<Settled> {
    return this.settle(await this.get(id), due);
  }

  /** Undo for pay and skip. */
  async undo({ before, transaction }: Settled): Promise<void> {
    await storage(() => this.repositories.repeating.unsettle(before, transaction?.id ?? null), "Couldn't undo that.");
  }

  /** Its past transactions stay. `alsoTransactions` is for undoing `createPaid`. */
  async delete(id: string, alsoTransactions: string[] = []): Promise<void> {
    await storage(() => this.repositories.repeating.delete(id, alsoTransactions), "Couldn't delete the repeating payment.");
  }

  private async settle(before: RepeatingPayment, due: LocalDay, transaction?: TransactionInput, amount?: number): Promise<Settled> {
    const alreadyDone = `${before.name} is already sorted out for that date.`;
    if (due < before.nextDue) throw new ConflictError(alreadyDone);
    const next = nextAfter(before, due);
    const done = await storage(
      () => this.repositories.repeating.settle({ id: before.id, from: before.nextDue, to: next, transaction, amount }),
      transaction ? "Couldn't save the payment. Nothing was changed." : "Couldn't skip the payment.",
    );
    if (!done) throw new ConflictError(alreadyDone);
    return { before, transaction: done.transaction, next };
  }

  private async save(id: string, input: Parameters<RepeatingRepository["update"]>[1]): Promise<RepeatingPayment> {
    const updated = await storage(() => this.repositories.repeating.update(id, input), "Couldn't save the repeating payment.");
    if (!updated) throw new NotFoundError("That repeating payment no longer exists.");
    return updated;
  }
}

/** One payment as a transaction, checked like any other. Its note is the name, so it can be recognised. */
const transactionOf = ({ type, amount, accountId, toAccountId, categoryId, name }: Omit<RepeatingInput, "unit" | "every" | "start">, date: LocalDay) =>
  parseInput(transactionInputSchema, {
    type,
    amount,
    accountId,
    ...(type === "transfer" ? { toAccountId } : { categoryId }),
    date,
    note: name,
  });
