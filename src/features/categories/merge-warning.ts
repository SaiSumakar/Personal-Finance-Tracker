/** What a merge does to budgets, or "" when the category being merged has none. `show` formats an amount. */
export function mergeBudgetWarning(from: { name: string; budget?: number }, into: { name: string; budget?: number }, show: (minor: number) => string): string {
  if (from.budget === undefined) return "";
  const kept = into.budget === undefined ? `${into.name} has no budget` : `${into.name} keeps its own budget`;
  return ` ${from.name}'s ${show(from.budget)} budget will be removed. ${kept}.`;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The merge confirmation: what moves to `into`, the budget that goes, and that it's final. */
export function mergeMessage(
  from: { name: string; budget?: number; usage: { transactions: number; repeating: number } },
  into: { name: string; budget?: number },
  show: (minor: number) => string,
): string {
  const { transactions, repeating } = from.usage;
  const parts = [transactions > 0 && plural(transactions, "transaction"), repeating > 0 && plural(repeating, "repeating payment")].filter(Boolean);
  const verb = transactions + repeating === 1 ? "moves" : "move";
  const moves = parts.length > 0 ? `${parts.join(" and ")} ${verb} to ${into.name}` : `Nothing to move to ${into.name}`;
  return `${moves}, and ${from.name} is removed.${mergeBudgetWarning(from, into, show)} This can't be undone.`;
}
