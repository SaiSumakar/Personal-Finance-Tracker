import type { BackupData, MergePlan } from "../backup";

export interface BackupRepository {
  readAll(): Promise<BackupData>;
  /** Wipes everything and writes `data`, in one exclusive transaction: all or nothing. */
  replaceAll(data: BackupData): Promise<void>;
  /** Wipes everything, settings included, and puts the first-launch defaults back: all or nothing. */
  reset(): Promise<void>;
  /** Writes what planMerge worked out, in one exclusive transaction. */
  merge(plan: MergePlan): Promise<void>;
}
