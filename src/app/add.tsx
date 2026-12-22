import { useLocalSearchParams } from "expo-router";

import { EntrySheet } from "@/features/entry/screens/EntrySheet";

/**
 * Quick-add sheet; `?id=` opens an existing transaction for editing. `?from=` / `?to=` with
 * `amount` (minor units) starts a transfer out of or into that account.
 */
export default function AddRoute() {
  const { id, from, to, amount } = useLocalSearchParams<{ id?: string; from?: string; to?: string; amount?: string }>();
  const minor = Number(amount);
  const start = (from || to) && Number.isInteger(minor) && minor > 0 ? { from, to, amount: minor } : undefined;
  return <EntrySheet id={id} start={start} />;
}
