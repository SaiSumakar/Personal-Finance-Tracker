import { and, asc, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";

import type { Transaction, TransactionFilter } from "@/domain/entities/transaction";
import type { NewTransaction, TransactionChanges, TransactionRepository } from "@/domain/repositories/transaction.repository";
import type { TransactionInput } from "@/domain/schemas";

import type { DataSource } from "../data-source";
import { transactions } from "../schema";

export class SQLiteTransactionRepository implements TransactionRepository {
  private readonly ds: DataSource;
  constructor(ds: DataSource) {
    this.ds = ds;
  }

  async create(input: NewTransaction, id?: string): Promise<Transaction> {
    const rows = await this.ds.db
      .insert(transactions)
      .values({ id: id ?? this.ds.newId(), ...input })
      .returning();
    return rows[0];
  }

  async update(id: string, input: TransactionInput): Promise<Transaction | null> {
    const rows = await this.ds.db
      .update(transactions)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(transactions.id, id))
      .returning();
    return rows[0] ?? null;
  }

  async getById(id: string): Promise<Transaction | null> {
    const rows = await this.ds.db.select().from(transactions).where(eq(transactions.id, id)).limit(1);
    return rows[0] ?? null;
  }

  async delete(id: string): Promise<Transaction | null> {
    const rows = await this.ds.db.delete(transactions).where(eq(transactions.id, id)).returning();
    return rows[0] ?? null;
  }

  async apply({ remove = [], add }: TransactionChanges): Promise<Transaction[]> {
    return this.ds.exclusive(async (tx) => {
      if (remove.length > 0) await tx.delete(transactions).where(inArray(transactions.id, remove));
      const added: Transaction[] = [];
      for (const { input, id, createdAt } of add) {
        const rows = await tx.insert(transactions).values({ id: id ?? this.ds.newId(), ...input, createdAt }).returning();
        added.push(rows[0]);
      }
      return added;
    });
  }

  async list(filter: TransactionFilter = {}): Promise<Transaction[]> {
    const { range, types, accountIds, categoryIds, search } = filter;
    return this.ds.db
      .select()
      .from(transactions)
      .where(
        and(
          range ? and(gte(transactions.date, range.start), lt(transactions.date, range.end)) : undefined,
          types?.length ? inArray(transactions.type, types) : undefined,
          accountIds?.length
            ? or(inArray(transactions.accountId, accountIds), inArray(transactions.toAccountId, accountIds))
            : undefined,
          categoryIds?.length ? inArray(transactions.categoryId, categoryIds) : undefined,
          // instr, not LIKE: a typed "%" or "_" is matched literally.
          search?.trim() ? sql`instr(lower(${transactions.note}), lower(${search.trim()})) > 0` : undefined,
        ),
      )
      .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id));
  }

  async oldestDate(): Promise<string | null> {
    const rows = await this.ds.db.select({ date: transactions.date }).from(transactions).orderBy(asc(transactions.date)).limit(1);
    return rows[0]?.date ?? null;
  }
}
