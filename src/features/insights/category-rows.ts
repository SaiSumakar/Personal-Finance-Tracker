import type { Category } from "@/domain/entities/category";
import { openActivity, type ActivityLink } from "@/features/activity/open-activity";
import { paletteColor, type Palette } from "@/theme";

export type CategoryRow = {
  key: string;
  name: string;
  color: string;
  amount: number;
  /** Share of all the rows, in whole percent. */
  pct: number;
  /** The category's monthly budget, when it applies to what is shown. */
  budget?: number;
  over: boolean;
  onPress: () => void;
};

/** Whole percents of the amounts that add up to exactly 100 (largest remainder), or all 0 for no money. */
function percents(amounts: number[]): number[] {
  const total = amounts.reduce((t, a) => t + a, 0);
  const out = amounts.map((a) => (total ? Math.floor((a * 100) / total) : 0));
  if (!total) return out;
  const byRemainder = amounts.map((a, i) => ({ i, rest: a * 100 - out[i] * total })).sort((a, b) => b.rest - a.rest);
  for (const { i } of byRemainder.slice(0, 100 - out.reduce((t, p) => t + p, 0))) out[i]++;
  return out;
}

/** The rolled-up rest of the categories: "3 more categories". */
const restName = (count: number) => `${count} more ${count === 1 ? "category" : "categories"}`;

/**
 * Spending slices as rows to draw (Home's "Where it went", Insights' bars): the category's name
 * and color (the rolled-up rest is "N more categories" in ink, a neutral no category uses, so it can't pass
 * for a real category such as "Other"), over budget or not, and a tap that opens those transactions
 * in the period and accounts of `link`. Category budgets are monthly and cover every account, so
 * they only count in the month view without an account filter.
 */
export function toCategoryRows<S extends { categoryId: string | null; amount: number; count?: number }>(
  slices: S[],
  link: Omit<ActivityLink, "categoryId">,
  refs: { categoryById: Map<string, Category>; budgets: Map<string | null, number> },
  colors: Palette,
): (S & CategoryRow)[] {
  const budgeted = link.period === "month" && !link.accountIds?.length;
  const pcts = percents(slices.map((s) => s.amount));
  return slices.map((s, i) => {
    const category = s.categoryId ? refs.categoryById.get(s.categoryId) : undefined;
    const budget = budgeted && s.categoryId ? refs.budgets.get(s.categoryId) : undefined;
    return {
      ...s,
      key: s.categoryId ?? "rest",
      name: s.categoryId === null ? restName(s.count ?? 0) : (category?.name ?? "Other"),
      color: category ? paletteColor(colors, category.colorIndex) : colors.ink,
      pct: pcts[i],
      budget,
      over: budget !== undefined && s.amount > budget,
      onPress: () => openActivity({ ...link, categoryId: s.categoryId }),
    };
  });
}
