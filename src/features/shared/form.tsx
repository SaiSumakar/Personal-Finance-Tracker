import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";

import { ValidationError } from "@/application/errors";
import { Button } from "@/components/controls";
import { Bone, Skeleton } from "@/components/Skeleton";
import { showSnackbar } from "@/components/Snackbar";
import { bumpLedger, messageOf } from "@/features/ledger/ledger.store";
import { spacing } from "@/theme";

import { withUnarchive } from "./unarchive";

// What the account and category forms share.

/**
 * Runs a form action: on success refreshes the ledger, goes back and confirms with `done`;
 * on failure keeps the form open with field errors and the message.
 */
export function useFormAction() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>, done: string) => {
    try {
      // An archived account or category: the person is asked to unarchive it; "no" keeps the form open.
      if (!(await withUnarchive(action))) return;
      bumpLedger();
      router.back();
      showSnackbar(done);
    } catch (e) {
      setErrors(e instanceof ValidationError ? e.fields : {});
      setMessage(messageOf(e));
    }
  };
  return { run, errors, setErrors, message };
}

/** A form's shape while it loads. */
export function FormSkeleton() {
  return (
    <Skeleton label="Loading">
      <View style={{ padding: spacing.lg, gap: spacing.lg }}>
        <Bone height={48} />
        <Bone height={40} round />
        <Bone height={48} />
        <Bone height={48} round />
      </View>
    </Skeleton>
  );
}

type FormRun = ReturnType<typeof useFormAction>["run"];

/**
 * Archive or unarchive through `run`; `noun` names the item in the confirmation ("Account archived").
 * With `ask`, archiving asks first; `ask.other` adds a way out besides Cancel (Android shows up to three buttons).
 */
export function ArchiveButton({
  archived,
  noun,
  run,
  setArchived,
  ask,
}: {
  archived: boolean;
  noun: string;
  run: FormRun;
  setArchived: (archived: boolean) => Promise<void>;
  ask?: { title: string; body: string; other?: { text: string; onPress: () => void } };
}) {
  const change = () => void run(() => setArchived(!archived), archived ? `${noun} unarchived` : `${noun} archived. Its history stays.`);
  return (
    <Button
      label={archived ? "Unarchive" : "Archive"}
      icon={archived ? "unarchive" : "archive"}
      variant="outline"
      onPress={() =>
        ask && !archived
          ? Alert.alert(ask.title, ask.body, [
              { text: "Cancel", style: "cancel" },
              ...(ask.other ? [ask.other] : []),
              { text: ask.other ? "Archive anyway" : "Archive", onPress: change },
            ])
          : change()
      }
    />
  );
}

/** Asks before deleting something that has no transactions. */
export function confirmDelete(name: string, onDelete: () => void) {
  Alert.alert(`Delete ${name}?`, "This can't be undone. It has no transactions, so no history is lost.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: onDelete },
  ]);
}
