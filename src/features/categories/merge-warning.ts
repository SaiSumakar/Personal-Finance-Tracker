/** What a merge does to budgets, or "" when the category being merged has none. `show` formats an amount. */
export function mergeBudgetWarning(from: { name: string; budget?: number }, into: { name: string; budget?: number }, show: (minor: number) => string): string {
  if (from.budget === undefined) return "";
  const kept = into.budget === undefined ? `${into.name} has no budget` : `${into.name} keeps its own budget`;
  return ` ${from.name}'s ${show(from.budget)} budget will be removed. ${kept}.`;
}
