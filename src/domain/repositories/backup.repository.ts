import type { BackupData } from "../backup";

export interface BackupRepository {
  readAll(): Promise<BackupData>;
  /** Wipes everything and writes `data`, in one exclusive transaction: all or nothing. */
  replaceAll(data: BackupData): Promise<void>;
  /** Wipes everything, settings included, and puts the first-launch defaults back: all or nothing. */
  reset(): Promise<void>;
  /** Inserts new records (see planMerge), in one exclusive transaction. */
  insert(data: Omit<BackupData, "settings">): Promise<void>;
}
