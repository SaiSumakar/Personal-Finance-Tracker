import { container } from "@/di/container";

import { useLedgerQuery } from "./ledger.store";

/**
 * Every account (with its balance) and category, archived included, plus the budgets: the names,
 * colors and limits screens draw with. They don't depend on a screen's filters, so pickers and
 * filter sheets never blink while results load.
 */
export function useRefs() {
  return useLedgerQuery(async () => {
    const { accountService, categoryService, budgetService } = container();
    const [accounts, categories, budgets] = await Promise.all([
      accountService.list({ includeArchived: true }),
      categoryService.list({ includeArchived: true }),
      budgetService.byCategory(),
    ]);
    return {
      accounts,
      categories,
      accountById: new Map(accounts.map((a) => [a.id, a])),
      categoryById: new Map(categories.map((c) => [c.id, c])),
      budgets,
    };
  }, "refs");
}

/** Leaves out archived items, except those in `keep` (already chosen, so they stay visible). */
export const withoutArchived = <T extends { id: string; archivedAt: Date | null }>(items: T[], keep: readonly (string | null | undefined)[]) =>
  items.filter((item) => !item.archivedAt || keep.includes(item.id));
