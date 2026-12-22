import type { AccountRepository } from "@/domain/repositories/account.repository";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { TransactionInput } from "@/domain/schemas";

import { ArchivedError, fieldError, storage } from "./errors";

type References = Pick<TransactionInput, "type" | "accountId" | "toAccountId" | "categoryId">;

/**
 * Accounts and category must exist; new entries can't use archived ones (an edit may keep the
 * archived account or category it already had); the category kind must match the type.
 */
export async function checkReferences(
  repositories: { accounts: AccountRepository; categories: CategoryRepository },
  input: References,
  existing: References | null,
): Promise<void> {
  const accountIds = [
    ["accountId", input.accountId, existing?.accountId],
    ["toAccountId", input.toAccountId, existing?.toAccountId],
  ] as const;
  for (const [field, id, previous] of accountIds) {
    if (!id) continue;
    const account = await storage(() => repositories.accounts.getById(id), "Couldn't check the account.");
    if (!account) throw fieldError(field, "That account no longer exists.");
    if (account.archivedAt && id !== previous) throw new ArchivedError(field, { kind: "account", id, name: account.name });
  }

  if (!input.categoryId) return;
  const categoryId = input.categoryId;
  const category = await storage(() => repositories.categories.getById(categoryId), "Couldn't check the category.");
  if (!category) throw fieldError("categoryId", "That category no longer exists.");
  if (category.kind !== input.type) throw fieldError("categoryId", `${category.name} is an ${category.kind} category.`);
  if (category.archivedAt && categoryId !== existing?.categoryId) throw new ArchivedError("categoryId", { kind: "category", id: categoryId, name: category.name });
}
