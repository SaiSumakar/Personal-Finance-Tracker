/**
 * Settings that can change for every installed app without an update: edit
 * `app-config.json` in the public trace-releases repo and push.
 */
const CONFIG_URL = "https://raw.githubusercontent.com/SaiSumakar/trace-releases/main/app-config.json";

export const RELEASES_DOWNLOAD_URL = "https://github.com/SaiSumakar/trace-releases/releases/latest/download/Trace.apk";

export type AppConfig = {
  feedbackEmail?: unknown;
  latestVersion?: unknown;
  downloadUrl?: unknown;
};

/** The online config, or null when it cannot be read: offline, missing, or not JSON. */
export async function readAppConfig(): Promise<AppConfig | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    // no-store: GitHub's raw CDN and the HTTP cache would otherwise hide a fresh release for minutes.
    const response = await fetch(CONFIG_URL, { signal: controller.signal, cache: "no-store" });
    const config: unknown = response.ok ? await response.json() : null;
    return config && typeof config === "object" ? (config as AppConfig) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
