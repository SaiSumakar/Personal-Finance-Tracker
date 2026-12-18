import type { Period } from "@/domain/dates";
import type { Category } from "@/domain/entities/category";
import { openActivity } from "@/features/activity/open-activity";
import { paletteColor, type Palette } from "@/theme";

export type CategoryRow = {
  key: string;
  name: string;
  color: string;
  amount: number;
  /** Share of all the rows, in whole percent. */
  pct: number;
  over: boolean;
  onPress: () => void;
};

/**
 * Spending slices as rows to draw (Home's "Where it went", Insights' bars): the category's name
 * and color ("Other" for the rest), over budget or not, and a tap that opens those transactions.
 * Category budgets are monthly, so they only count in the month view.
 */
export function toCategoryRows(
  slices: { categoryId: string | null; amount: number }[],
  period: Period,
  refs: { categoryById: Map<string, Category>; budgets: Map<string | null, number> },
  colors: Palette,
): CategoryRow[] {
  const total = slices.reduce((t, s) => t + s.amount, 0);
  return slices.map((s) => {
    const category = s.categoryId ? refs.categoryById.get(s.categoryId) : undefined;
    const budget = period === "month" && s.categoryId ? refs.budgets.get(s.categoryId) : undefined;
    return {
      key: s.categoryId ?? "other",
      name: category?.name ?? "Other",
      color: category ? paletteColor(colors, category.colorIndex) : colors.inkMuted,
      amount: s.amount,
      pct: total ? Math.round((s.amount / total) * 100) : 0,
      over: budget !== undefined && s.amount > budget,
      onPress: () => openActivity(period, s.categoryId),
    };
  });
}
