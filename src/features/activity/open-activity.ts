import { router } from "expo-router";

import type { Period } from "@/domain/dates";

/** Shows Activity for a period, narrowed to one category when given. */
export function openActivity(period: Period, categoryId?: string | null) {
  router.navigate({ pathname: "/activity", params: { period, ...(categoryId ? { categoryId } : {}) } });
}
