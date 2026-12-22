import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import type { RepeatingPayment } from "@/domain/entities/repeating";
import { noteKey, type Transaction } from "@/domain/entities/transaction";
import type { Link } from "@/domain/repeating";
import type { RepeatingRepository } from "@/domain/repositories/repeating.repository";
import type { TransactionInput } from "@/domain/schemas";

import type { DataSource, Db } from "../data-source";
import { notDeleted, repeatingPayments, transactionColumns, transactions } from "../schema";

const NO_LINK = { repeatingId: null, repeatingDue: null };

export class SQLiteRepeatingRepository implements RepeatingRepository {
  private readonly ds: DataSource;
  constructor(ds: DataSource) {
    this.ds = ds;
  }

  async list(): Promise<RepeatingPayment[]> {
    return this.ds.db.select().from(repeatingPayments).orderBy(asc(repeatingPayments.nextDue), sql`lower(${repeatingPayments.name})`);
  }

  async getById(id: string): Promise<RepeatingPayment | null> {
    const rows = await this.ds.db.select().from(repeatingPayments).where(eq(repeatingPayments.id, id)).limit(1);
    return rows[0] ?? null;
  }

  async links(): Promise<Link[]> {
    const { repeatingId, repeatingDue } = transactions;
    const rows = await this.ds.db.select({ repeatingId, repeatingDue }).from(transactions).where(and(isNotNull(repeatingId), isNotNull(repeatingDue), notDeleted()));
    return rows as Link[];
  }

  async past({ id, type, name, nextDue }: RepeatingPayment, limit: number): Promise<Transaction[]> {
    const { note, repeatingId, date, createdAt } = transactions;
    const untracked = and(isNull(repeatingId), eq(transactions.type, type), lt(date, nextDue), notDeleted());
    // Names match by noteKey, which SQLite can't do (its lower() is ASCII only): pick the notes here, then the rows by them.
    const notes = (await this.ds.db.selectDistinct({ note }).from(transactions).where(and(untracked, isNotNull(note))))
      .flatMap((row) => (row.note && noteKey(row.note) === noteKey(name) ? [row.note] : []));
    return this.ds.db
      .select(transactionColumns)
      .from(transactions)
      .where(or(and(eq(repeatingId, id), notDeleted()), and(untracked, inArray(note, notes))))
      .orderBy(desc(date), desc(createdAt), desc(transactions.id))
      .limit(limit);
  }

  async create(input: Parameters<RepeatingRepository["create"]>[0], first?: TransactionInput) {
    return this.ds.exclusive(async (tx) => {
      const [payment] = await tx.insert(repeatingPayments).values({ id: this.ds.newId(), ...input }).returning();
      const transaction = first ? await this.record(tx, { repeatingId: payment.id, repeatingDue: input.start }, first) : null;
      return { payment, transaction };
    });
  }

  async update(id: string, input: Parameters<RepeatingRepository["update"]>[1]): Promise<RepeatingPayment | null> {
    const rows = await this.ds.db
      .update(repeatingPayments)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(repeatingPayments.id, id))
      .returning();
    return rows[0] ?? null;
  }

  async pay(link: Link, by: TransactionInput | string, amount?: number): Promise<Transaction | null> {
    return this.ds.exclusive(async (tx) => {
      const [paid] =
        typeof by === "string"
          ? await tx.update(transactions).set(link).where(and(eq(transactions.id, by), isNull(transactions.repeatingDue), notDeleted())).returning(transactionColumns)
          : [await this.record(tx, link, by)];
      if (!paid) return null;
      // Foreign keys are off in here, so a payment deleted meanwhile has to be noticed by hand.
      const payment = await tx.update(repeatingPayments).set({ updatedAt: new Date(), amount }).where(eq(repeatingPayments.id, link.repeatingId)).returning();
      if (payment.length === 0) throw new Error("The repeating payment is gone.");
      return paid;
    });
  }

  async undoPay(before: Pick<RepeatingPayment, "id" | "amount">, transactionId: string, added: boolean): Promise<void> {
    await this.ds.exclusive(async (tx) => {
      const it = eq(transactions.id, transactionId);
      if (added) await tx.delete(transactions).where(it);
      else await tx.update(transactions).set(NO_LINK).where(it);
      await tx.update(repeatingPayments).set({ amount: before.amount, updatedAt: new Date() }).where(eq(repeatingPayments.id, before.id));
    });
  }

  async link(links: (Link & { id: string })[]): Promise<void> {
    if (links.length === 0) return;
    await this.ds.exclusive(async (tx) => {
      for (const { id, ...link } of links) await tx.update(transactions).set(link).where(eq(transactions.id, id));
    });
  }

  async delete(id: string, transactionIds: string[] = []): Promise<void> {
    await this.ds.exclusive(async (tx) => {
      if (transactionIds.length > 0) await tx.delete(transactions).where(inArray(transactions.id, transactionIds));
      // By hand: exclusive transactions run where foreign keys (and SET NULL) are off.
      await tx.update(transactions).set(NO_LINK).where(eq(transactions.repeatingId, id));
      await tx.delete(repeatingPayments).where(eq(repeatingPayments.id, id));
    });
  }

  private async record(tx: Db, link: Link, input: TransactionInput): Promise<Transaction> {
    const [row] = await tx.insert(transactions).values({ id: this.ds.newId(), ...input, ...link }).returning(transactionColumns);
    return row;
  }
}
