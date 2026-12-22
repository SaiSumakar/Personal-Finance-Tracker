import { useDeferredValue, useEffect, useEffectEvent, useMemo, useState } from "react";
import { create } from "zustand";

import { showSnackbar } from "@/components/Snackbar";

// One counter for "the data changed". Every write bumps it; every read hook re-runs on it.
// This replaces stores that refetch each other.
const useLedgerStore = create(() => ({ version: 0 }));

export const bumpLedger = () => useLedgerStore.setState((s) => ({ version: s.version + 1 }));

type Result<T> = { stamp: string; key: string | null; data?: T; error: string | null };

/**
 * Runs `load` on mount, whenever `key` changes, and after every ledger write. `key` names what
 * the load depends on (e.g. `account:${id}`). Keeps the previous data while reloading.
 */
export function useLedgerQuery<T>(load: () => Promise<T>, key: string) {
  const version = useLedgerStore((s) => s.version);
  const [result, setResult] = useState<Result<T>>({ stamp: "", key: null, error: null });
  const stamp = `${key}#${version}`;
  const run = useEffectEvent(load);

  useEffect(() => {
    let current = true;
    run()
      .then((data) => current && setResult({ stamp, key, data, error: null }))
      .catch((error: unknown) =>
        // Old data stays only for the same inputs (a failed refresh); another period's rows must not pass as these.
        current && setResult((r) => ({ stamp, key, data: r.key === key ? r.data : undefined, error: messageOf(error) })),
      );
    return () => {
      current = false;
    };
    // key is part of stamp.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp]);

  return {
    data: result.data,
    error: result.error,
    loading: result.stamp !== stamp,
    /** Which inputs `data` belongs to, and which are current. */
    dataKey: result.key,
    key,
  };
}

/**
 * For screens whose inputs change under the person's finger (period, filters, search). Returns
 * data only when it belongs to the inputs on screen, and lets React build it at low priority so
 * the tabs answer at once and a long list doesn't block them. Undefined while a new period or
 * filter loads or renders: draw skeletons then. A ledger write (same inputs) keeps the old data
 * on screen until the new is ready, so saving never flashes skeletons.
 */
export function useFreshData<T>(query: Query<T>): T | undefined {
  const tagged = useMemo(() => ({ key: query.dataKey, data: query.data }), [query.dataKey, query.data]);
  // useDeferredValue keeps showing the previous value while it renders the next, so check whose it is.
  const shown = useDeferredValue(tagged);
  const settled = useSettled(query.key);
  return shown.key === query.key && settled ? shown.data : undefined;
}

/** Like useFreshData without the low-priority render: for screens that defer only part of the data. */
export function useCurrentData<T>(query: Query<T>): T | undefined {
  const settled = useSettled(query.key);
  return query.dataKey === query.key && settled ? query.data : undefined;
}

type Query<T> = { data?: T; dataKey: string | null; key: string };

/**
 * False for MIN_SKELETON_MS after `key` changes (true from the first render). A local query often
 * answers in a few frames; without this floor a switch skeleton would only flash.
 */
function useSettled(key: string): boolean {
  const [settledKey, setSettledKey] = useState(key);
  useEffect(() => {
    if (settledKey === key) return;
    const timer = setTimeout(() => setSettledKey(key), MIN_SKELETON_MS);
    return () => clearTimeout(timer);
  }, [key, settledKey]);
  return settledKey === key;
}

/** Once inputs change, skeletons stay at least this long so they read as loading, not a flicker. */
const MIN_SKELETON_MS = 300;

/** The message to show a person for a failed action. */
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");

/** Shows a failed action's message in a snackbar; use as `.catch(notifyError)`. */
export const notifyError = (error: unknown) => showSnackbar(messageOf(error));
