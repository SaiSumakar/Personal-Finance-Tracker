import { useLocalSearchParams } from "expo-router";

import { isLocalDay, type Period } from "@/domain/dates";
import { ActivityScreen } from "@/features/activity/screens/ActivityScreen";

/** Home and Insights link here with a period, category and accounts; a new link starts fresh. */
export default function ActivityRoute() {
  const { period, day, categoryId, accountIds, at } = useLocalSearchParams<{
    period?: Period;
    day?: string;
    categoryId?: string;
    accountIds?: string;
    at?: string;
  }>();
  return (
    <ActivityScreen
      key={`${period}:${day}:${categoryId}:${accountIds}:${at}`}
      initial={{ period, day: isLocalDay(day) ? day : undefined, categoryId, accountIds: accountIds?.split(",") }}
    />
  );
}
