/** A monthly (per cycle) budget. categoryId null = the overall budget. */
export type Budget = {
  id: string;
  categoryId: string | null;
  /** Minor units, > 0. */
  amount: number;
};

/** The overall budget's id; a category budget's id is its category id, so each exists once. */
export const OVERALL_BUDGET_ID = "overall";
