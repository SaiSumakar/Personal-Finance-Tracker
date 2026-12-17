import { useLocalSearchParams } from "expo-router";

import { EntrySheet } from "@/features/entry/screens/EntrySheet";

/** Quick-add sheet; `?id=` opens an existing transaction for editing. */
export default function AddRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <EntrySheet id={id} />;
}
