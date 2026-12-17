import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";

export default function SettingsRoute() {
  return (
    <Screen title="Settings">
      <EmptyState title="Stored only on this phone" body="Trace keeps your data on this device. Nothing is uploaded." />
    </Screen>
  );
}
