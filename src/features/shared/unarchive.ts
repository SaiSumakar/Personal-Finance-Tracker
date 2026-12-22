import { Alert } from "react-native";

import { ArchivedError } from "@/application/errors";
import { container } from "@/di/container";
import { bumpLedger } from "@/features/ledger/ledger.store";

/** Asks to unarchive what `error` names, and does it on yes. False when the person says no. */
export async function askUnarchive(error: ArchivedError): Promise<boolean> {
  const { kind, id, name } = error.item;
  const yes = await new Promise<boolean>((resolve) =>
    Alert.alert(
      `${name} is archived`,
      `Unarchive this ${kind} to use it again?`,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Unarchive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
  if (!yes) return false;
  const { accountService, categoryService } = container();
  await (kind === "account" ? accountService : categoryService).setArchived(id, false);
  bumpLedger();
  return true;
}

/**
 * Runs `action`. If it needs an archived account or category, offers to unarchive it and runs it
 * again (once per archived item it meets). `null` when the person said no; other errors are thrown.
 */
export async function withUnarchive<T>(action: () => Promise<T>): Promise<{ value: T } | null> {
  try {
    return { value: await action() };
  } catch (error) {
    if (!(error instanceof ArchivedError)) throw error;
    return (await askUnarchive(error)) ? withUnarchive(action) : null;
  }
}
