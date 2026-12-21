import { and, asc, eq, inArray, sql } from "drizzle-orm";

import type { RepeatingPayment } from "@/domain/entities/repeating";
import type { RepeatingRepository, Settlement } from "@/domain/repositories/repeating.repository";
import type { TransactionInput } from "@/domain/schemas";

import type { DataSource, Db } from "../data-source";
import { repeatingPayments, transactions } from "../schema";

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

  async create(input: Parameters<RepeatingRepository["create"]>[0], transaction?: TransactionInput) {
    return this.ds.exclusive(async (tx) => {
      const [payment] = await tx.insert(repeatingPayments).values({ id: this.ds.newId(), ...input }).returning();
      return { payment, transaction: transaction ? await this.record(tx, payment.id, transaction) : null };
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

  async settle({ id, from, to, transaction, amount }: Settlement) {
    return this.ds.exclusive(async (tx) => {
      const moved = await tx
        .update(repeatingPayments)
        .set({ nextDue: to, updatedAt: new Date(), ...(amount === undefined ? {} : { amount }) })
        .where(and(eq(repeatingPayments.id, id), eq(repeatingPayments.nextDue, from)))
        .returning();
      if (moved.length === 0) return null;
      return { transaction: transaction ? await this.record(tx, id, transaction) : null };
    });
  }

  async unsettle(before: Pick<RepeatingPayment, "id" | "nextDue" | "amount">, transactionId: string | null): Promise<void> {
    await this.ds.exclusive(async (tx) => {
      if (transactionId) await tx.delete(transactions).where(eq(transactions.id, transactionId));
      await tx
        .update(repeatingPayments)
        .set({ nextDue: before.nextDue, amount: before.amount, updatedAt: new Date() })
        .where(eq(repeatingPayments.id, before.id));
    });
  }

  async delete(id: string, transactionIds: string[] = []): Promise<void> {
    await this.ds.exclusive(async (tx) => {
      if (transactionIds.length > 0) await tx.delete(transactions).where(inArray(transactions.id, transactionIds));
      // By hand: exclusive transactions run where foreign keys (and SET NULL) are off.
      await tx.update(transactions).set({ repeatingId: null }).where(eq(transactions.repeatingId, id));
      await tx.delete(repeatingPayments).where(eq(repeatingPayments.id, id));
    });
  }

  private async record(tx: Db, repeatingId: string, input: TransactionInput) {
    const [row] = await tx.insert(transactions).values({ id: this.ds.newId(), ...input, repeatingId }).returning();
    return row;
  }
}
