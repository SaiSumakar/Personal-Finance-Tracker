import { useLocalSearchParams } from "expo-router";

import { RepeatingFormScreen } from "@/features/repeating/screens/RepeatingFormScreen";

export default function RepeatingRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RepeatingFormScreen id={id} />;
}
