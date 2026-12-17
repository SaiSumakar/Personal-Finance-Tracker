import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { MAX_BACKUP_BYTES } from "@/domain/backup";

/**
 * Writes the backup to the app's cache and opens the share sheet, so the person chooses where
 * it goes (Drive, Files, email to self). Returns false if sharing isn't available.
 */
export async function shareBackupFile(text: string, day: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = new File(Paths.cache, `trace-backup-${day}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  try {
    await Sharing.shareAsync(file.uri, { mimeType: "application/json", dialogTitle: "Save your Trace backup", UTI: "public.json" });
  } finally {
    // The unencrypted copy shouldn't linger in the cache once it has been handed over.
    if (file.exists) file.delete();
  }
  return true;
}

/** Lets the person pick a backup file and returns its text, or null if they cancelled. */
export async function pickBackupFile(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain", "*/*"], copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const file = new File(asset.uri);
  const size = asset.size ?? file.size ?? 0;
  if (size > MAX_BACKUP_BYTES) throw new Error("That file is too large to be a Trace backup.");
  try {
    return await file.text();
  } finally {
    if (file.exists) file.delete();
  }
}
