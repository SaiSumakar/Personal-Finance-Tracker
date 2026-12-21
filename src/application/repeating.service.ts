import { addDays, type LocalDay } from "@/domain/dates";
import type { RepeatingPayment } from "@/domain/entities/repeating";
import { noteKey, type Transaction } from "@/domain/entities/transaction";
import { duePayments, insightWindow, repeatSuggestions, type RepeatSuggestion } from "@/domain/insights";
import { belongsTo, comingUp, firstOpen, openDates, MAX_EARLY_DAYS, nextAfter, resumeFrom, type Due } from "@/domain/repeating";
import type { AccountRepository } from "@/domain/repositories/account.repository";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { RepeatingRepository } from "@/domain/repositories/repeating.repository";
import type { TransactionRepository } from "@/domain/repositories/transaction.repository";
import { repeatingInputSchema, transactionInputSchema, type RepeatingInput, type TransactionInput } from "@/domain/schemas";

import { ConflictError, fieldError, NotFoundError, parseInput, storage } from "./errors";
import { checkReferences } from "./references";

/** What `pay` or `skip` did, for Undo. */
export type Settled = { before: RepeatingPayment; transaction: Transaction | null; next: LocalDay };

export type FellDue = { name: string; amount: number; categoryId: string | null; accountId?: string; due: LocalDay };
const pick = ({ name, amount, categoryId, accountId }: Omit<FellDue, "due">) => ({ name, amount, categoryId, accountId });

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
    return comingUp(active, await this.logged(active, today), today);
  }

  /** Every repeating payment with its oldest open date, soonest first. */
  async listWithDue(today: LocalDay): Promise<{ payment: RepeatingPayment; due: LocalDay }[]> {
    const payments = await this.list();
    const logged = await this.logged(payments, today);
    return payments.map((payment) => ({ payment, due: firstOpen(payment, logged) })).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  }

  /** Payments that look monthly but aren't tracked or in `ignored`, and can be tracked as they are. */
  async suggestions(today: LocalDay, ignored: string[]): Promise<{ suggestions: RepeatSuggestion[]; nothingTracked: boolean }> {
    const { transactions, accounts, categories } = this.repositories;
    const [payments, history, usableAccounts, usableCategories] = await Promise.all([
      this.list(),
      storage(() => transactions.list({ range: insightWindow(today, 1), types: ["expense"] }), "Couldn't load your transactions."),
      storage(() => accounts.list(), "Couldn't load your accounts."),
      storage(() => categories.list(), "Couldn't load your categories."),
    ]);
    // Both lists leave out archived items, which can't take new entries.
    const usable = new Set([...usableAccounts, ...usableCategories].map((x) => x.id));
    const skip = new Set([...ignored, ...payments.filter((p) => p.type === "expense").map((p) => noteKey(p.name))]);
    return {
      suggestions: repeatSuggestions(history, today, skip).filter((s) => usable.has(s.accountId ?? "") && usable.has(s.categoryId ?? "")),
      nothingTracked: payments.length === 0,
    };
  }

  /**
   * Expenses that fell due from `first` to `last` and have nothing recorded, by date: tracked ones,
   * and ones that look monthly but aren't tracked or in `ignored`. Saved with this name and date,
   * a tracked one counts as paid.
   */
  async fellDue(first: LocalDay, last: LocalDay, today: LocalDay, ignored: string[]): Promise<FellDue[]> {
    const payments = (await this.list()).filter((p) => p.type === "expense");
    const [logged, history] = await Promise.all([
      this.logged(payments, today),
      storage(() => this.repositories.transactions.list({ range: insightWindow(today, 1), types: ["expense"] }), "Couldn't load your transactions."),
    ]);
    const tracked = payments
      .filter((p) => !p.pausedAt)
      .flatMap((p) => openDates(p, logged, last).filter((due) => due >= first).map((due) => ({ ...pick(p), due })));
    const skip = new Set([...ignored, ...payments.map((p) => noteKey(p.name))]);
    const detected = duePayments(history, { start: first, end: addDays(last, 1) }).filter((d) => !skip.has(noteKey(d.name)));
    return [...tracked, ...detected.map((d) => ({ ...pick(d), due: d.due }))].sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  }

  /** Tracks suggestions as monthly, continuing from the last payment: all or none. */
  async track(suggestions: RepeatSuggestion[]): Promise<RepeatingPayment[]> {
    const added: RepeatingPayment[] = [];
    try {
      for (const { name, amount, accountId, categoryId, last } of suggestions) {
        const input = { type: "expense", name, amount, accountId, categoryId, unit: "month", every: 1, start: last };
        added.push((await this.createPaid(input, false)).payment);
      }
    } catch (e) {
      for (const p of added) await this.delete(p.id);
      throw e;
    }
    return added;
  }

  /** What was already paid (or received) for it, newest first. */
  async past(payment: RepeatingPayment): Promise<Transaction[]> {
    const all = await storage(() => this.repositories.transactions.list({ types: [payment.type] }), "Couldn't load your transactions.");
    return all.filter((t) => belongsTo(payment, t));
  }

  /** Starts on `start`, which is the first date to pay. */
  async create(raw: unknown): Promise<RepeatingPayment> {
    const input = await this.checked(raw, null);
    const { payment } = await storage(() => this.repositories.repeating.create({ ...input, nextDue: input.start }), "Couldn't save the repeating payment.");
    return payment;
  }

  /** `start` was already paid: continues from the date after it. With `record`, that first payment is saved too. */
  async createPaid(raw: unknown, record: boolean): Promise<{ payment: RepeatingPayment; transaction: Transaction | null }> {
    const input = await this.checked(raw, null);
    const first = record ? transactionOf(input, input.start) : undefined;
    return storage(
      () => this.repositories.repeating.create({ ...input, nextDue: nextAfter(input, input.start) }, first),
      "Couldn't save the repeating payment.",
    );
  }

  /** With `newDates`, `start` is the next date to pay; without, the dates stay as they are. */
  async update(id: string, raw: unknown, newDates: boolean): Promise<RepeatingPayment> {
    const existing = await this.get(id);
    const input = await this.checked(raw, existing);
    const { unit, every, start } = existing;
    return this.save(id, newDates ? { ...input, nextDue: input.start } : { ...input, unit, every, start });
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

  /** The transactions that can settle a date of one of these. */
  private async logged(payments: RepeatingPayment[], today: LocalDay): Promise<Transaction[]> {
    if (payments.length === 0) return [];
    const oldest = payments.reduce((min, p) => (p.nextDue < min ? p.nextDue : min), today);
    const range = { start: addDays(oldest, -MAX_EARLY_DAYS), end: addDays(today, 1) };
    return storage(() => this.repositories.transactions.list({ range }), "Couldn't load your transactions.");
  }

  /** Two with one name and type would settle each other's dates, so the name must be free. */
  private async checked(raw: unknown, existing: RepeatingPayment | null): Promise<RepeatingInput> {
    const input = parseInput(repeatingInputSchema, raw);
    await checkReferences(this.repositories, input, existing);
    const clash = (await this.list()).find((p) => p.id !== existing?.id && p.type === input.type && noteKey(p.name) === noteKey(input.name));
    if (clash) throw fieldError("name", `${clash.name} already repeats. Use another name, or edit that one.`);
    return input;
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
