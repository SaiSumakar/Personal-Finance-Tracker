import { create } from "zustand";

type SettingsState = {
  hideBalances: boolean;
  toggleHideBalances: () => void;
};

// shortcut: in-memory only; persist through the settings table when the settings service lands (Phase 2).
export const useSettingsStore = create<SettingsState>((set) => ({
  hideBalances: false,
  toggleHideBalances: () => set((s) => ({ hideBalances: !s.hideBalances })),
}));
