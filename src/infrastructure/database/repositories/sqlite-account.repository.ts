import { asc, eq, isNull, or, sql } from "drizzle-orm";

import type { Account, AccountBalance } from "@/domain/entities/account";
import type { AccountRepository } from "@/domain/repositories/account.repository";
import type { AccountInput } from "@/domain/schemas";

import type { DataSource } from "../data-source";
import { accounts, transactions } from "../schema";

export class SQLiteAccountRepository implements AccountRepository {
  private readonly ds: DataSource;
  constructor(ds: DataSource) {
    this.ds = ds;
  }

  async list(options: { includeArchived?: boolean } = {}): Promise<Account[]> {
    return this.ds.db
      .select()
      .from(accounts)
      .where(options.includeArchived ? undefined : isNull(accounts.archivedAt))
      .orderBy(asc(accounts.sortOrder), sql`lower(${accounts.name})`);
  }

  async getById(id: string): Promise<Account | null> {
    const rows = await this.ds.db.select().from(accounts).where(eq(accounts.id, id)).limit(1);
    return rows[0] ?? null;
  }

  async create(input: AccountInput): Promise<Account> {
    const rows = await this.ds.db
      .insert(accounts)
      .values({ id: this.ds.newId(), ...input })
      .returning();
    return rows[0];
  }

  async update(id: string, input: AccountInput): Promise<Account | null> {
    const rows = await this.ds.db
      .update(accounts)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(accounts.id, id))
      .returning();
    return rows[0] ?? null;
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    await this.ds.db
      .update(accounts)
      .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
      .where(eq(accounts.id, id));
  }

  async delete(id: string): Promise<void> {
    await this.ds.db.delete(accounts).where(eq(accounts.id, id));
  }

  async hasTransactions(id: string): Promise<boolean> {
    const rows = await this.ds.db
      .select({ id: transactions.id })
      .from(transactions)
      .where(or(eq(transactions.accountId, id), eq(transactions.toAccountId, id)))
      .limit(1);
    return rows.length > 0;
  }

  async balances(): Promise<AccountBalance[]> {
    // Every transaction becomes signed movements: expense and transfer-out leave accountId,
    // income arrives at accountId, transfer-in arrives at toAccountId.
    const rows = await this.ds.db.all<{ accountId: string; balance: number }>(sql`
      SELECT a.id AS accountId, a.opening_balance + COALESCE(SUM(m.delta), 0) AS balance
      FROM ${accounts} a
      LEFT JOIN (
        SELECT account_id AS id, CASE type WHEN 'income' THEN amount ELSE -amount END AS delta
        FROM ${transactions}
        UNION ALL
        SELECT to_account_id AS id, amount AS delta
        FROM ${transactions}
        WHERE type = 'transfer'
      ) m ON m.id = a.id
      GROUP BY a.id
    `);
    return rows.map((row) => ({ accountId: row.accountId, balance: Number(row.balance) }));
  }
}
