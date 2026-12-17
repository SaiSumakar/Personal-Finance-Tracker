import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";

export default function InsightsRoute() {
  return (
    <Screen title="Insights">
      <EmptyState title="Not enough data yet" body="Add a couple of weeks of spending to see where your money goes." />
    </Screen>
  );
}
