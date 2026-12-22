import type { Account, AccountBalance } from "../entities/account";
import type { LocalDay } from "../dates";
import type { AccountInput } from "../schemas";

export type NewAccount = AccountInput & { balanceAsOf?: LocalDay | null };

export interface AccountRepository {
  list(options?: { includeArchived?: boolean }): Promise<Account[]>;
  getById(id: string): Promise<Account | null>;
  create(input: NewAccount): Promise<Account>;
  update(id: string, input: AccountInput): Promise<Account | null>;
  setArchived(id: string, archived: boolean): Promise<void>;
  /** Only for accounts with no transactions; the foreign key refuses otherwise. */
  delete(id: string): Promise<void>;
  hasTransactions(id: string): Promise<boolean>;
  hasRepeating(id: string): Promise<boolean>;
  /** Derived balances for every account (opening + in − out). */
  balances(): Promise<AccountBalance[]>;
}
