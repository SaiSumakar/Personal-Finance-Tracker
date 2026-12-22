import { DEFAULT_SETTINGS, type Settings } from "@/domain/entities/settings";
import type { SettingsRepository } from "@/domain/repositories/settings.repository";
import { settingsUpdateSchema, type SettingsUpdate } from "@/domain/schemas";

import { parseInput, storage } from "./errors";

type Key = keyof Settings;
const KEYS = Object.keys(DEFAULT_SETTINGS) as Key[];

/** Stored text → typed value; anything unreadable falls back to the default for that key. */
function parse(key: Key, raw: string | null | undefined): unknown {
  if (raw === undefined) return DEFAULT_SETTINGS[key];
  switch (key) {
    case "hideBalances":
    case "showQuickCards":
    case "budgetTipDismissed":
      return raw === "1";
    case "cycleStartDay":
      return Number(raw);
    case "lastBackupAt":
      return raw === null ? null : new Date(raw);
    case "catchUpDraft":
    case "ignoredRepeats":
      try {
        return JSON.parse(raw ?? "");
      } catch {
        return null; // Not a list: the check below falls back to the default.
      }
    default:
      return raw;
  }
}

function serialize(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value === "boolean") return value ? "1" : "0";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export class SettingsService {
  private readonly repository: SettingsRepository;
  constructor(repository: SettingsRepository) {
    this.repository = repository;
  }

  async get(): Promise<Settings> {
    const raw = await storage(() => this.repository.getAll(), "Couldn't load your settings.");

    const settings = { ...DEFAULT_SETTINGS };
    for (const key of KEYS) {
      const checked = settingsUpdateSchema.safeParse({ [key]: parse(key, raw[key]) });
      if (checked.success && key in checked.data) Object.assign(settings, checked.data);
    }
    return settings;
  }

  async update(patch: SettingsUpdate): Promise<Settings> {
    const checked = parseInput(settingsUpdateSchema, patch);
    const entries = Object.fromEntries(Object.entries(checked).map(([key, value]) => [key, serialize(value)]));
    await storage(() => this.repository.set(entries), "Couldn't save your settings.");
    return this.get();
  }
}
