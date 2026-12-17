import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";

export default function ActivityRoute() {
  return (
    <Screen title="Activity" showAdd>
      <EmptyState title="No transactions yet" body="Everything you add shows up here, grouped by day." />
    </Screen>
  );
}
