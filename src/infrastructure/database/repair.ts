// Fixes for rows that older versions could leave behind and that a backup would refuse.
// Run at every start: cheap, and a no-op once clean.
export const REPAIRS = [
  // Earlier category merges could leave a budget behind for a deleted category.
  "DELETE FROM budgets WHERE category_id IS NOT NULL AND category_id NOT IN (SELECT id FROM categories);",
  // A category's kind could once change while it had a budget; budgets are for expense categories only.
  "DELETE FROM budgets WHERE category_id IN (SELECT id FROM categories WHERE kind <> 'expense');",
].join("\n");
