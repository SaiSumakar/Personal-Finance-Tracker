import { DEFAULT_SETTINGS, type Settings } from "@/domain/entities/settings";
import type { SettingsRepository } from "@/domain/repositories/settings.repository";
import { settingsUpdateSchema, type SettingsUpdate } from "@/domain/schemas";

import { RepositoryError, ValidationError } from "./errors";

type Key = keyof Settings;
const KEYS = Object.keys(DEFAULT_SETTINGS) as Key[];

/** Stored text → typed value; anything unreadable falls back to the default for that key. */
function parse(key: Key, raw: string | null | undefined): unknown {
  if (raw === undefined) return DEFAULT_SETTINGS[key];
  switch (key) {
    case "hideBalances":
    case "appLock":
      return raw === "1";
    case "cycleStartDay":
      return Number(raw);
    case "lastBackupAt":
      return raw === null ? null : new Date(raw);
    default:
      return raw;
  }
}

function serialize(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value === "boolean") return value ? "1" : "0";
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export class SettingsService {
  private readonly repository: SettingsRepository;
  constructor(repository: SettingsRepository) {
    this.repository = repository;
  }

  async get(): Promise<Settings> {
    let raw: Record<string, string | null>;
    try {
      raw = await this.repository.getAll();
    } catch (error) {
      throw new RepositoryError("Couldn't load your settings.", error);
    }

    const settings = { ...DEFAULT_SETTINGS };
    for (const key of KEYS) {
      const checked = settingsUpdateSchema.safeParse({ [key]: parse(key, raw[key]) });
      if (checked.success && key in checked.data) Object.assign(settings, checked.data);
    }
    return settings;
  }

  async update(patch: SettingsUpdate): Promise<Settings> {
    const checked = settingsUpdateSchema.safeParse(patch);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      throw new ValidationError(issue.message, { [String(issue.path[0])]: issue.message });
    }

    const entries = Object.fromEntries(
      Object.entries(checked.data).map(([key, value]) => [key, serialize(value)]),
    );
    try {
      await this.repository.set(entries);
    } catch (error) {
      throw new RepositoryError("Couldn't save your settings.", error);
    }
    return this.get();
  }
}
