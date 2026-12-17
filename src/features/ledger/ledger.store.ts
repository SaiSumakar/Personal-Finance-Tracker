import { useEffect, useEffectEvent, useState } from "react";
import { create } from "zustand";

// One counter for "the data changed". Every write bumps it; every read hook re-runs on it.
// This replaces stores that refetch each other.
const useLedgerStore = create(() => ({ version: 0 }));

export const bumpLedger = () => useLedgerStore.setState((s) => ({ version: s.version + 1 }));

type Result<T> = { stamp: string; data?: T; error: string | null };

/**
 * Runs `load` on mount, whenever `key` changes, and after every ledger write. `key` names what
 * the load depends on (e.g. `account:${id}`). Keeps the previous data while reloading.
 */
export function useLedgerQuery<T>(load: () => Promise<T>, key: string) {
  const version = useLedgerStore((s) => s.version);
  const [result, setResult] = useState<Result<T>>({ stamp: "", error: null });
  const stamp = `${key}#${version}`;
  const run = useEffectEvent(load);

  useEffect(() => {
    let current = true;
    run()
      .then((data) => current && setResult({ stamp, data, error: null }))
      .catch((error: unknown) =>
        current && setResult((r) => ({ ...r, stamp, error: error instanceof Error ? error.message : String(error) })),
      );
    return () => {
      current = false;
    };
  }, [stamp]);

  return { data: result.data, error: result.error, loading: result.stamp !== stamp };
}

/** The message to show a person for a failed action. */
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");
