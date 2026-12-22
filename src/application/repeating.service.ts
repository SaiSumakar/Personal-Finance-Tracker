import { addDays, cycleRange, type LocalDay } from "@/domain/dates";
import type { RepeatingPayment } from "@/domain/entities/repeating";
import { noteKey, type Transaction } from "@/domain/entities/transaction";
import { duePayments, insightWindow, repeatSuggestions, type RepeatSuggestion } from "@/domain/insights";
import { belongsTo, billsDue, comingUp, firstOpen, linksFor, lookalike, lookFrom, nextAfter, openDates, resumeFrom, type Bill, type Due, type Link } from "@/domain/repeating";
import type { AccountRepository } from "@/domain/repositories/account.repository";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { RepeatingRepository } from "@/domain/repositories/repeating.repository";
import type { TransactionRepository } from "@/domain/repositories/transaction.repository";
import { repeatingInputSchema, transactionInputSchema, type RepeatingInput, type TransactionInput } from "@/domain/schemas";

import { ConflictError, fieldError, NotFoundError, parseInput, storage } from "./errors";
import { checkReferences } from "./references";

/** What `pay` or `skip` did, for Undo. `added`: the transaction is new, not one that was linked. */
export type Settled = { before: RepeatingPayment; transaction: Transaction | null; added: boolean; next: LocalDay };

export type FellDue = { name: string; amount: number; categoryId: string | null; accountId?: string; due: LocalDay; /** Set when it is tracked. */ repeatingId?: string };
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

  /** Every repeating payment and every date that is paid: what entries are matched against. */
  async tracked(): Promise<{ payments: RepeatingPayment[]; links: Link[] }> {
    const [payments, links] = await Promise.all([this.list(), this.links()]);
    return { payments, links };
  }

  /** What is due, late, or comes up in the next 30 days. */
  async comingUp(today: LocalDay): Promise<{ items: Due[]; toPay: number; late: number }> {
    const active = (await this.list()).filter((p) => !p.pausedAt);
    return comingUp(active, await this.links(), today);
  }

  /** Tracked expenses still to pay by the end of the budget month containing `today`, late ones included. */
  async billsDue(today: LocalDay, startDay: number): Promise<Bill[]> {
    const { payments, links } = await this.tracked();
    return billsDue(payments, links, cycleRange(today, startDay));
  }

  /** Every repeating payment with its oldest open date, soonest first. */
  async listWithDue(): Promise<{ payment: RepeatingPayment; due: LocalDay }[]> {
    const { payments, links } = await this.tracked();
    return payments.map((payment) => ({ payment, due: firstOpen(payment, links) })).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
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
   * and ones that look monthly but aren't tracked or in `ignored`.
   */
  async fellDue(first: LocalDay, last: LocalDay, today: LocalDay, ignored: string[]): Promise<FellDue[]> {
    const payments = (await this.list()).filter((p) => p.type === "expense");
    const [links, history] = await Promise.all([
      this.links(),
      storage(() => this.repositories.transactions.list({ range: insightWindow(today, 1), types: ["expense"] }), "Couldn't load your transactions."),
    ]);
    const tracked = payments
      .filter((p) => !p.pausedAt)
      .flatMap((p) => openDates(p, links, last).filter((due) => due >= first).map((due) => ({ ...pick(p), due, repeatingId: p.id })));
    const skip = new Set([...ignored, ...payments.map((p) => noteKey(p.name))]);
    const detected = duePayments(history, { start: first, end: addDays(last, 1) }).filter((d) => !skip.has(noteKey(d.name)));
    return [...tracked, ...detected.map((d) => ({ ...pick(d), due: d.due }))].sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  }

  /** Tracks suggestions, continuing from the last payment: all or none. */
  async track(suggestions: RepeatSuggestion[]): Promise<RepeatingPayment[]> {
    const added: RepeatingPayment[] = [];
    try {
      for (const { name, amount, accountId, categoryId, last, unit, every } of suggestions) {
        const input = { type: "expense", name, amount, accountId, categoryId, unit, every, start: last };
        const checked = await this.checked(input, null);
        added.push((await this.insert(checked, nextAfter(checked, last))).payment);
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

  /** Starts on `start`, which is the first date to pay. Entries already added by hand that clearly pay its dates are linked. */
  async create(raw: unknown): Promise<RepeatingPayment> {
    const input = await this.checked(raw, null);
    const { payment } = await this.insert(input, input.start);
    await this.linkPast(payment);
    return payment;
  }

  /**
   * `start` is being paid right now. With `record` that payment is saved too; without, the caller
   * saves it, linked to `start` (until then the date is simply due).
   */
  async createPaid(raw: unknown, record: boolean): Promise<{ payment: RepeatingPayment; transaction: Transaction | null }> {
    const input = await this.checked(raw, null);
    const created = await this.insert(input, input.start, record ? transactionOf(input, input.start) : undefined);
    if (record) await this.linkPast(created.payment);
    return created;
  }

  /** With `newDates`, `start` is the next date to pay; without, the dates stay as they are. What is paid stays paid either way. */
  async update(id: string, raw: unknown, newDates: boolean): Promise<RepeatingPayment> {
    const existing = await this.get(id);
    const input = await this.checked(raw, existing);
    if (!newDates) {
      const { unit, every, start } = existing;
      return this.save(id, { ...input, unit, every, start });
    }
    if ((await this.links()).some((l) => l.repeatingId === id && l.repeatingDue === input.start)) {
      throw fieldError("start", `${existing.name} is already paid for that date. Pick another one.`);
    }
    return this.save(id, { ...input, nextDue: input.start });
  }

  /** The usual amount, for payments from now on. */
  async setAmount(id: string, amount: number): Promise<void> {
    await this.save(id, { amount });
  }

  async setPaused(id: string, paused: boolean, today: LocalDay): Promise<RepeatingPayment> {
    const existing = await this.get(id);
    if (paused) return this.save(id, { pausedAt: new Date() });
    const nextDue = firstOpen({ ...existing, nextDue: resumeFrom(existing, today) }, await this.links());
    return this.save(id, { pausedAt: null, nextDue });
  }

  /** Undo for setPaused. */
  async undoPaused({ id, pausedAt, nextDue }: RepeatingPayment): Promise<void> {
    await this.save(id, { pausedAt, nextDue });
  }

  /** An expense added by hand, not linked to anything, that could already be the payment for `due`. */
  async lookalike(payment: RepeatingPayment, due: LocalDay, today: LocalDay): Promise<Transaction | null> {
    const range = { start: lookFrom(payment, due), end: addDays(today, 1) };
    const entries = await storage(() => this.repositories.transactions.list({ range, types: [payment.type] }), "Couldn't load your transactions.");
    return lookalike(payment, due, entries);
  }

  /**
   * Records the payment for `due`. `amount` and `accountId` change this payment only, unless
   * `keepAmount`.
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

  /** Counts transaction `transactionId`, added by hand, as the payment for `due`. */
  async payWith(id: string, due: LocalDay, transactionId: string): Promise<Settled> {
    return this.settle(await this.get(id), due, transactionId);
  }

  /** Moves past `due` (the oldest open date) without recording anything. */
  async skip(id: string, due: LocalDay): Promise<Settled> {
    const before = await this.get(id);
    if (due < before.nextDue) throw new ConflictError(`${before.name} ${ALREADY_DONE}`);
    const after = await this.save(id, { nextDue: nextAfter(before, due) });
    return { before, transaction: null, added: false, next: firstOpen(after, await this.links()) };
  }

  /** Undo for pay and skip. */
  async undo({ before, transaction, added }: Settled): Promise<void> {
    if (transaction) await storage(() => this.repositories.repeating.undoPay(before, transaction.id, added), "Couldn't undo that.");
    else await this.save(before.id, { nextDue: before.nextDue });
  }

  /** Its past transactions stay, except `alsoTransactions` (Undo for createPaid). */
  async delete(id: string, alsoTransactions: string[] = []): Promise<void> {
    await storage(() => this.repositories.repeating.delete(id, alsoTransactions), "Couldn't delete the repeating payment.");
  }

  private links(): Promise<Link[]> {
    return storage(() => this.repositories.repeating.links(), "Couldn't load your repeating payments.");
  }

  private insert(input: RepeatingInput, nextDue: LocalDay, first?: TransactionInput) {
    return storage(() => this.repositories.repeating.create({ ...input, nextDue }, first), "Couldn't save the repeating payment.");
  }

  /** For a payment just added: links the entries that clearly pay its dates. Not ones from before `start`: that is the first date to pay. */
  private async linkPast(payment: RepeatingPayment): Promise<void> {
    const { transactions, repeating } = this.repositories;
    await storage(async () => {
      const entries = (await transactions.list({ types: [payment.type] })).filter((t) => t.date >= payment.start);
      await repeating.link(linksFor([payment], await repeating.links(), entries));
    }, "The repeating payment is saved, but Trace couldn't check your earlier entries.");
  }

  /** An entry is matched by name and type, so two payments can't share them. */
  private async checked(raw: unknown, existing: RepeatingPayment | null): Promise<RepeatingInput> {
    const input = parseInput(repeatingInputSchema, raw);
    await checkReferences(this.repositories, input, existing);
    const clash = (await this.list()).find((p) => p.id !== existing?.id && p.type === input.type && noteKey(p.name) === noteKey(input.name));
    if (clash) throw fieldError("name", `${clash.name} already repeats. Use another name, or edit that one.`);
    return input;
  }

  private async settle(before: RepeatingPayment, due: LocalDay, by: TransactionInput | string, amount?: number): Promise<Settled> {
    const done = `${before.name} ${ALREADY_DONE}`;
    if (due < before.nextDue) throw new ConflictError(done);
    const transaction = await storage(
      () => this.repositories.repeating.pay({ repeatingId: before.id, repeatingDue: due }, by, amount),
      "Couldn't save the payment. Nothing was changed.",
      done,
    );
    if (!transaction) throw new ConflictError(done);
    return { before, transaction, added: typeof by !== "string", next: firstOpen(before, await this.links()) };
  }

  private async save(id: string, input: Parameters<RepeatingRepository["update"]>[1]): Promise<RepeatingPayment> {
    const updated = await storage(() => this.repositories.repeating.update(id, input), "Couldn't save the repeating payment.");
    if (!updated) throw new NotFoundError("That repeating payment no longer exists.");
    return updated;
  }
}

const ALREADY_DONE = "is already sorted out for that date.";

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
