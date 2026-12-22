import { and, asc, eq, isNull, isNotNull, or, sql } from "drizzle-orm";

import type { Account, AccountBalance } from "@/domain/entities/account";
import type { AccountRepository, NewAccount } from "@/domain/repositories/account.repository";

import type { DataSource } from "../data-source";
import { accounts, notDeleted, repeatingPayments, transactions } from "../schema";
import { ArchivableRepository } from "./archivable.repository";

export class SQLiteAccountRepository extends ArchivableRepository<Account, NewAccount> implements AccountRepository {
  constructor(ds: DataSource) {
    super(ds, accounts);
  }

  async list(options: { includeArchived?: boolean } = {}): Promise<Account[]> {
    return this.ds.db
      .select()
      .from(accounts)
      .where(options.includeArchived ? undefined : isNull(accounts.archivedAt))
      .orderBy(asc(accounts.sortOrder), sql`lower(${accounts.name})`);
  }

  async hasTransactions(id: string): Promise<boolean> {
    const rows = await this.ds.db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(or(eq(transactions.accountId, id), eq(transactions.toAccountId, id)), notDeleted()))
      .limit(1);
    return rows.length > 0;
  }

  /** Only called when nothing live uses it. Deleted transactions that still point at it go first, for good. */
  override async delete(id: string): Promise<void> {
    // Not in an exclusive transaction: that connection has foreign keys (and their cascades) off.
    await this.ds.db.delete(transactions).where(and(or(eq(transactions.accountId, id), eq(transactions.toAccountId, id)), isNotNull(transactions.deletedAt)));
    await super.delete(id);
  }

  async hasRepeating(id: string): Promise<boolean> {
    const rows = await this.ds.db
      .select({ id: repeatingPayments.id })
      .from(repeatingPayments)
      .where(or(eq(repeatingPayments.accountId, id), eq(repeatingPayments.toAccountId, id)))
      .limit(1);
    return rows.length > 0;
  }

  async balances(): Promise<AccountBalance[]> {
    // Expense and transfer-out leave accountId, income arrives at accountId, transfer-in arrives at
    // toAccountId. Money dated before balance_as_of is already inside the opening balance the person
    // typed, so it's left out. One sum per account and side, so each uses its account index:
    // joining every transaction instead takes about five times as long.
    const counted = sql`t.deleted_at IS NULL AND (a.balance_as_of IS NULL OR t.date >= a.balance_as_of)`;
    const rows = await this.ds.db.all<{ accountId: string; balance: number }>(sql`
      SELECT a.id AS accountId, a.opening_balance
        + COALESCE((SELECT SUM(CASE t.type WHEN 'income' THEN t.amount ELSE -t.amount END) FROM ${transactions} t WHERE t.account_id = a.id AND ${counted}), 0)
        + COALESCE((SELECT SUM(t.amount) FROM ${transactions} t WHERE t.to_account_id = a.id AND ${counted}), 0) AS balance
      FROM ${accounts} a
    `);
    return rows.map((row) => ({ accountId: row.accountId, balance: Number(row.balance) }));
  }
}
