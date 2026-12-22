import { router } from "expo-router";

import type { LocalDay, Period } from "@/domain/dates";

export type ActivityLink = {
  period: Period;
  /** A day inside the period to show; today when left out. */
  day?: LocalDay;
  categoryId?: string | null;
  accountIds?: string[];
};

/** Shows Activity for a period, narrowed to a category and accounts when given. */
export function openActivity({ period, day, categoryId, accountIds }: ActivityLink) {
  router.navigate({
    pathname: "/activity",
    params: {
      period,
      ...(day ? { day } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(accountIds?.length ? { accountIds: accountIds.join(",") } : {}),
      // Makes every tap a new link, so it starts fresh even after the filters were changed in Activity.
      at: String(Date.now()),
    },
  });
}
