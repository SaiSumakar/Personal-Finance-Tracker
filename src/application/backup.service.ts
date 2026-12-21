import { BACKUP_FORMAT, BACKUP_VERSION, backupCounts, parseBackup, planMerge, type BackupFile } from "@/domain/backup";
import type { BackupRepository } from "@/domain/repositories/backup.repository";

import { RepositoryError, storage, ValidationError } from "./errors";

/** Settings that belong to this phone, not to the data: a restore keeps this phone's values. */
const DEVICE_SETTINGS = ["lastBackupAt", "repeatingLinked"];

/** Lists that aren't data: left out of backups (they can also outgrow a setting's size limit there). */
const NOT_BACKED_UP = ["catchUpDraft", "ignoredRepeats"];

export type BackupPreview = {
  file: BackupFile;
  counts: ReturnType<typeof backupCounts>;
  /** This phone already has transactions, so "replace" would lose them. */
  hereHasTransactions: boolean;
};

export class BackupService {
  private readonly backups: BackupRepository;
  constructor(backups: BackupRepository) {
    this.backups = backups;
  }

  /** The whole ledger as backup-file text. */
  async export(now = new Date()): Promise<{ text: string; counts: ReturnType<typeof backupCounts> }> {
    const data = await storage(() => this.backups.readAll(), "Couldn't read your data for the backup.");
    const settings = data.settings.filter((s) => !NOT_BACKED_UP.includes(s.key));
    const text = JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now, data: { ...data, settings } }, null, 1);
    return { text, counts: backupCounts(data) };
  }

  /** How much is on this phone. */
  async counts(): Promise<ReturnType<typeof backupCounts>> {
    return backupCounts(await storage(() => this.backups.readAll(), "Couldn't read your data."));
  }

  /** Deletes everything, settings included: the app is as it was at first launch. Can't be undone. */
  async reset(): Promise<void> {
    await storage(() => this.backups.reset(), "Couldn't delete your data. Nothing was changed.");
  }

  /** Checks a file and says what's in it. Nothing is written. */
  async preview(text: string): Promise<BackupPreview> {
    let file: BackupFile;
    try {
      file = parseBackup(text);
    } catch (error) {
      throw new ValidationError(error instanceof Error ? error.message : "This file can't be restored.");
    }
    const here = await storage(() => this.backups.readAll(), "Couldn't read your current data.");
    return { file, counts: backupCounts(file.data), hereHasTransactions: here.transactions.length > 0 };
  }

  /** Everything on this phone becomes the backup. All or nothing. */
  async replace(file: BackupFile): Promise<void> {
    const here = await storage(() => this.backups.readAll(), "Couldn't read your current data.");
    const settings = [
      ...file.data.settings.filter((s) => !DEVICE_SETTINGS.includes(s.key)),
      ...here.settings.filter((s) => DEVICE_SETTINGS.includes(s.key)),
    ];
    await this.write(() => this.backups.replaceAll({ ...file.data, settings }));
  }

  /** Adds what this phone doesn't have yet (see planMerge). `toCheck`: accounts whose balance the person should compare. */
  async merge(file: BackupFile): Promise<{ added: ReturnType<typeof backupCounts>; openingBalances: number; toCheck: string[] }> {
    const here = await storage(() => this.backups.readAll(), "Couldn't read your current data.");
    const plan = planMerge(here, file.data);
    await this.write(() => this.backups.merge(plan));
    return { added: backupCounts({ ...plan, settings: [] }), openingBalances: plan.openingBalances.length, toCheck: plan.toCheck };
  }

  private async write(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (error) {
      throw new RepositoryError("The backup couldn't be restored. Nothing on this phone was changed.", error);
    }
  }
}
