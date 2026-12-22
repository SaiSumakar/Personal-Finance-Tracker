import { useLocalSearchParams } from "expo-router";

import { UnrecordedScreen } from "@/features/catch-up/screens/UnrecordedScreen";

export default function UnrecordedRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <UnrecordedScreen id={id} />;
}
