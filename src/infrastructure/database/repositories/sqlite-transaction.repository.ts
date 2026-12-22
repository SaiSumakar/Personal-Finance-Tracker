import { and, asc, desc, eq, gte, inArray, isNotNull, lt, or, sql } from "drizzle-orm";

import type { Transaction, TransactionFilter } from "@/domain/entities/transaction";
import type { NewTransaction, TransactionChanges, TransactionRepository } from "@/domain/repositories/transaction.repository";

import type { DataSource } from "../data-source";
import { notDeleted, transactionColumns, transactions } from "../schema";

export class SQLiteTransactionRepository implements TransactionRepository {
  private readonly ds: DataSource;
  constructor(ds: DataSource) {
    this.ds = ds;
  }

  async create(input: NewTransaction): Promise<Transaction> {
    const rows = await this.ds.db
      .insert(transactions)
      .values({ id: this.ds.newId(), ...input })
      .returning(transactionColumns);
    return rows[0];
  }

  async update(id: string, input: NewTransaction): Promise<Transaction | null> {
    const rows = await this.ds.db
      .update(transactions)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(transactions.id, id), notDeleted()))
      .returning(transactionColumns);
    return rows[0] ?? null;
  }

  async getById(id: string): Promise<Transaction | null> {
    const rows = await this.ds.db.select(transactionColumns).from(transactions).where(and(eq(transactions.id, id), notDeleted())).limit(1);
    return rows[0] ?? null;
  }

  async delete(id: string): Promise<Transaction | null> {
    const rows = await this.ds.db
      .update(transactions)
      .set({ deletedAt: new Date() })
      .where(and(eq(transactions.id, id), notDeleted()))
      .returning(transactionColumns);
    return rows[0] ?? null;
  }

  async restore(id: string, unlink: boolean): Promise<Transaction | null> {
    const rows = await this.ds.db
      .update(transactions)
      .set({ deletedAt: null, ...(unlink ? { repeatingId: null, repeatingDue: null } : {}) })
      .where(and(eq(transactions.id, id), isNotNull(transactions.deletedAt)))
      .returning(transactionColumns);
    return rows[0] ?? null;
  }

  async purgeDeleted(before: Date): Promise<number> {
    const rows = await this.ds.db.delete(transactions).where(lt(transactions.deletedAt, before)).returning({ id: transactions.id });
    return rows.length;
  }

  async apply({ remove = [], add }: TransactionChanges): Promise<Transaction[]> {
    return this.ds.exclusive(async (tx) => {
      if (remove.length > 0) await tx.delete(transactions).where(inArray(transactions.id, remove));
      const added: Transaction[] = [];
      for (const { input, id, createdAt } of add) {
        const rows = await tx.insert(transactions).values({ id: id ?? this.ds.newId(), ...input, createdAt }).returning(transactionColumns);
        added.push(rows[0]);
      }
      return added;
    });
  }

  async list(filter: TransactionFilter = {}): Promise<Transaction[]> {
    const { range, types, accountIds, categoryIds, search } = filter;
    return this.ds.db
      .select(transactionColumns)
      .from(transactions)
      .where(
        and(
          notDeleted(),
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
    const rows = await this.ds.db.select({ date: transactions.date }).from(transactions).where(notDeleted()).orderBy(asc(transactions.date)).limit(1);
    return rows[0]?.date ?? null;
  }

  async firstEntered(): Promise<Date | null> {
    const rows = await this.ds.db.select({ at: transactions.createdAt }).from(transactions).where(notDeleted()).orderBy(asc(transactions.createdAt)).limit(1);
    return rows[0]?.at ?? null;
  }
}
