import type { BackupData } from "../backup";

export interface BackupRepository {
  readAll(): Promise<BackupData>;
  /** Wipes everything and writes `data`, in one exclusive transaction: all or nothing. */
  replaceAll(data: BackupData): Promise<void>;
  /** Inserts new records (see planMerge), in one exclusive transaction. */
  insert(data: Omit<BackupData, "settings">): Promise<void>;
}
