/** Raw key/value storage; the settings service parses and validates values. */
export interface SettingsRepository {
  getAll(): Promise<Record<string, string | null>>;
  set(entries: Record<string, string | null>): Promise<void>;
}
