export const CATEGORY_KINDS = ["expense", "income"] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

/** Must match the length of the theme's category palettes (checked by check-theme). */
export const CATEGORY_COLOR_COUNT = 8;

export type Category = {
  id: string;
  name: string;
  kind: CategoryKind;
  /** Index into the theme's category palette (0..CATEGORY_COLOR_COUNT-1). */
  colorIndex: number;
  icon: string | null;
  sortOrder: number;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
