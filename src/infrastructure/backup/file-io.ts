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

/**
 * Lets the person pick a backup file and returns its text, or null if they cancelled.
 * Uses the file system's own picker, which grants read access to the picked file
 * (a document-picker cache copy can't be read with the File API in Expo Go).
 */
export async function pickBackupFile(): Promise<string | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ["application/json", "text/plain", "application/octet-stream"] });
  if (picked.canceled) return null;
  const file = picked.result;
  if ((file.size ?? 0) > MAX_BACKUP_BYTES) throw new Error("That file is too large to be a Trace backup.");
  return file.text();
}
