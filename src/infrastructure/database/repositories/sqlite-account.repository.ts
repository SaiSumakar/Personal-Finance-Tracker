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
    // Every transaction becomes signed movements: expense and transfer-out leave accountId,
    // income arrives at accountId, transfer-in arrives at toAccountId. Movements dated before
    // balance_as_of are already inside the opening balance the person typed, so they're left out.
    const rows = await this.ds.db.all<{ accountId: string; balance: number }>(sql`
      SELECT a.id AS accountId, a.opening_balance + COALESCE(SUM(m.delta), 0) AS balance
      FROM ${accounts} a
      LEFT JOIN (
        SELECT account_id AS id, date, CASE type WHEN 'income' THEN amount ELSE -amount END AS delta
        FROM ${transactions}
        WHERE deleted_at IS NULL
        UNION ALL
        SELECT to_account_id AS id, date, amount AS delta
        FROM ${transactions}
        WHERE type = 'transfer' AND deleted_at IS NULL
      ) m ON m.id = a.id AND (a.balance_as_of IS NULL OR m.date >= a.balance_as_of)
      GROUP BY a.id
    `);
    return rows.map((row) => ({ accountId: row.accountId, balance: Number(row.balance) }));
  }
}
