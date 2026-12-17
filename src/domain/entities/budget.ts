/** A monthly (per cycle) budget. categoryId null = the overall budget. */
export type Budget = {
  id: string;
  categoryId: string | null;
  /** Minor units, > 0. */
  amount: number;
};
