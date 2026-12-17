import { Appearance } from "react-native";
import { create } from "zustand";

import { container } from "@/di/container";
import { DEFAULT_SETTINGS, type Settings, type Theme } from "@/domain/entities/settings";
import type { SettingsUpdate } from "@/domain/schemas";

type SettingsState = {
  settings: Settings;
  /** Call once after the container is ready. */
  load: () => Promise<void>;
  update: (patch: SettingsUpdate) => Promise<void>;
  toggleHideBalances: () => Promise<void>;
};

// Drives useColorScheme everywhere, so the theme setting needs no extra plumbing.
const applyTheme = (theme: Theme) => Appearance.setColorScheme(theme === "system" ? "unspecified" : theme);

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,

  load: async () => {
    const settings = await container().settingsService.get();
    applyTheme(settings.theme);
    set({ settings });
  },

  update: async (patch) => {
    const settings = await container().settingsService.update(patch);
    applyTheme(settings.theme);
    set({ settings });
  },

  toggleHideBalances: async () => {
    const previous = get().settings;
    // Optimistic: the eye responds instantly; roll back if saving fails.
    set({ settings: { ...previous, hideBalances: !previous.hideBalances } });
    try {
      await get().update({ hideBalances: !previous.hideBalances });
    } catch (error) {
      set({ settings: previous });
      throw error;
    }
  },
}));
