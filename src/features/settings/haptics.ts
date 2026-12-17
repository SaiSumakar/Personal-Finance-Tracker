import * as Haptics from "expo-haptics";

// A few meaningful taps only. Failures are ignored: haptics are a nicety, never required.
const quietly = (p: Promise<void>) => void p.catch(() => {});

export const haptics = {
  /** A transaction was saved. */
  saved: () => quietly(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something was deleted (Undo is on screen). */
  deleted: () => quietly(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** A tab or option changed. */
  selection: () => quietly(Haptics.selectionAsync()),
};
