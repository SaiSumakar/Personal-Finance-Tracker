import Constants from "expo-constants";
import { router } from "expo-router";
import * as Updates from "expo-updates";
import { Alert, Linking, Platform } from "react-native";
import { create } from "zustand";

import { isNewerVersion } from "@/domain/version";

import { RELEASES_DOWNLOAD_URL, readAppConfig } from "./app-config";
import { useSettingsStore } from "./stores/settings.store";

export type ApkUpdate = { version: string; url: string };

/** A newer APK found this session, for the Settings row. Null when up to date or not checked. */
export const useApkUpdate = create<{ apk: ApkUpdate | null }>(() => ({ apk: null }));

/** The APK's version: with the appVersion runtime policy it is also what over-the-air updates target. */
export const installedVersion = () => Updates.runtimeVersion || Constants.expoConfig?.version || "?";

export function downloadApk({ url }: ApkUpdate) {
  Linking.openURL(url).catch(() => Alert.alert("Couldn't open the download", `Open ${url} in your browser.`));
}

/** Reads the releases config. "offline" when it can't be reached; null when this APK is the newest. */
export async function checkForApk(): Promise<ApkUpdate | null | "offline"> {
  const config = await readAppConfig();
  if (!config) return "offline";
  const installed = installedVersion();
  if (!isNewerVersion(config.latestVersion, installed)) {
    useApkUpdate.setState({ apk: null });
    return null;
  }
  const apk = {
    version: config.latestVersion as string,
    url: typeof config.downloadUrl === "string" && config.downloadUrl.startsWith("https://") ? config.downloadUrl : RELEASES_DOWNLOAD_URL,
  };
  useApkUpdate.setState({ apk });
  return apk;
}

/**
 * On launch: tells the person once per new APK, asking for a backup first. After that only
 * Settings shows it. Over-the-air updates need nothing here: expo-updates fetches them on launch.
 */
export async function promptForApkOnLaunch() {
  // Dev builds have no real version to compare; only installed APKs are told.
  if (Platform.OS !== "android" || __DEV__) return;
  const apk = await checkForApk();
  if (!apk || apk === "offline") return;
  const { settings, update } = useSettingsStore.getState();
  if (settings.updatePromptedVersion === apk.version) return;
  await update({ updatePromptedVersion: apk.version });

  Alert.alert(
    `Trace ${apk.version} is available`,
    "Export a backup before you install it. Your data stays on this phone when you update, but a backup is your own copy if anything goes wrong.",
    [
      { text: "Later", style: "cancel" },
      { text: "Back up first", onPress: () => router.push("/backup") },
      { text: "Download", onPress: () => downloadApk(apk) },
    ],
  );
}
