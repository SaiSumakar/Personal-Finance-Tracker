import { useLocalSearchParams } from "expo-router";

import type { Period } from "@/domain/dates";
import { ActivityScreen } from "@/features/activity/screens/ActivityScreen";

/** Home's "Where it went" links here with a period and category; a new link starts fresh. */
export default function ActivityRoute() {
  const { period, categoryId } = useLocalSearchParams<{ period?: Period; categoryId?: string }>();
  return <ActivityScreen key={`${period}:${categoryId}`} initialPeriod={period} initialCategoryId={categoryId} />;
}
