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

/**
 * Spending slices as rows to draw (Home's "Where it went", Insights' bars): the category's name
 * and color ("Other" for the rest), over budget or not, and a tap that opens those transactions
 * in the period and accounts of `link`. Category budgets are monthly and cover every account, so
 * they only count in the month view without an account filter.
 */
export function toCategoryRows<S extends { categoryId: string | null; amount: number }>(
  slices: S[],
  link: Omit<ActivityLink, "categoryId">,
  refs: { categoryById: Map<string, Category>; budgets: Map<string | null, number> },
  colors: Palette,
): (S & CategoryRow)[] {
  const total = slices.reduce((t, s) => t + s.amount, 0);
  const budgeted = link.period === "month" && !link.accountIds?.length;
  return slices.map((s) => {
    const category = s.categoryId ? refs.categoryById.get(s.categoryId) : undefined;
    const budget = budgeted && s.categoryId ? refs.budgets.get(s.categoryId) : undefined;
    return {
      ...s,
      key: s.categoryId ?? "other",
      name: category?.name ?? "Other",
      color: category ? paletteColor(colors, category.colorIndex) : colors.inkMuted,
      pct: total ? Math.round((s.amount / total) * 100) : 0,
      budget,
      over: budget !== undefined && s.amount > budget,
      onPress: () => openActivity({ ...link, categoryId: s.categoryId }),
    };
  });
}
