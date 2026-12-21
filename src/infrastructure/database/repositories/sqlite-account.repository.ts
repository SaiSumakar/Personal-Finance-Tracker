import { asc, eq, isNull, or, sql } from "drizzle-orm";

import type { Account, AccountBalance } from "@/domain/entities/account";
import type { AccountRepository } from "@/domain/repositories/account.repository";
import type { AccountInput } from "@/domain/schemas";

import type { DataSource } from "../data-source";
import { accounts, repeatingPayments, transactions } from "../schema";
import { ArchivableRepository } from "./archivable.repository";

export class SQLiteAccountRepository extends ArchivableRepository<Account, AccountInput> implements AccountRepository {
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
      .where(or(eq(transactions.accountId, id), eq(transactions.toAccountId, id)))
      .limit(1);
    return rows.length > 0;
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
