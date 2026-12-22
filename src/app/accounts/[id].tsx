import { useLocalSearchParams } from "expo-router";

import { AccountFormScreen } from "@/features/accounts/screens/AccountFormScreen";

export default function AccountRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AccountFormScreen id={id} />;
}
