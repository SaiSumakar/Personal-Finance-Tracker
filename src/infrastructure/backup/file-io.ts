import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { MAX_BACKUP_BYTES } from "@/domain/backup";

const DOWNLOADS = "content://com.android.externalstorage.documents/document/primary%3ADownload";

/** A tree URI ends in ".../tree/primary%3ADownload%2FTrace": show "Download/Trace". */
export const folderLabel = (uri: string) => decodeURIComponent(uri).replace(/\/+$/, "").split(":").pop() || "the folder you picked";

/**
 * Android only: writes the file into a folder the person chose, so Trace knows it was saved.
 * Uses the remembered folder when it still works; otherwise (or with `pick`) asks for one, opening
 * on Downloads. Android doesn't let apps use Download itself, so people make a folder inside it.
 * Returns the folder's URI, or null if they cancelled the picker.
 */
export async function saveBackupFile(text: string, stamp: string, remembered: string | null, pick = false): Promise<string | null> {
  const name = `trace-backup-${stamp}.json`;
  if (remembered && !pick) {
    try {
      new Directory(remembered).createFile(name, "application/json").write(text);
      return remembered;
    } catch {
      // Folder deleted or permission gone: ask again below.
    }
  }
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync(remembered ?? DOWNLOADS);
  } catch (e) {
    if (e instanceof Error && /cancel/i.test(e.message)) return null;
    throw e;
  }
  folder.createFile(name, "application/json").write(text);
  return folder.uri;
}

/**
 * Writes the backup to the app's cache and opens the share sheet, so the person chooses where
 * it goes (Drive, Files, email to self). Returns false if sharing isn't available.
 */
export async function shareBackupFile(text: string, stamp: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = new File(Paths.cache, `trace-backup-${stamp}.json`);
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
