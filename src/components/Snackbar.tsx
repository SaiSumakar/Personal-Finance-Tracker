import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { create } from "zustand";

import { IconButton } from "@/components/controls";
import { useTabBarSpace } from "@/components/FloatingTabBar";
import { fabSize, radius, spacing, touchTarget, type, useColors } from "@/theme";

type SnackbarAction = { label: string; onPress: () => void };
type Snack = { id: number; message: string; action?: SnackbarAction };

const useSnackbarStore = create<{ snack: Snack | null }>(() => ({ snack: null }));

let nextId = 0;

/** Transient feedback with an optional action (usually "Undo"). Replaces any snackbar on screen. */
export function showSnackbar(message: string, action?: SnackbarAction) {
  useSnackbarStore.setState({ snack: { id: ++nextId, message, action } });
  AccessibilityInfo.announceForAccessibility(action ? `${message}. ${action.label} available.` : message);
}

const dismiss = (id: number) =>
  useSnackbarStore.setState((s) => (s.snack?.id === id ? { snack: null } : s));

// Long enough to read and reach "Undo"; plain messages go sooner. Android stretches both to the
// person's "Time to take action" setting.
const DURATION_MS = { action: 10000, plain: 4000 };

function useScreenReader() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setOn);
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/** Render once, at the root. */
export function SnackbarHost() {
  const snack = useSnackbarStore((s) => s.snack);
  const colors = useColors();
  // Android tab screens have a floating Add button above the tab bar; sit above it.
  const tabBarSpace = useTabBarSpace() + (Platform.OS === "android" ? fabSize + spacing.md : 0);

  const screenReader = useScreenReader();
  // The id of the snackbar under a finger: its timer waits, and starts over on release.
  const [heldId, setHeldId] = useState<number | null>(null);
  const held = snack !== null && heldId === snack.id;
  // With a screen reader, finding "Undo" can take any time: it stays until used, closed or replaced.
  const stays = screenReader && !!snack?.action;

  useEffect(() => {
    if (!snack || held || stays) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    void AccessibilityInfo.getRecommendedTimeoutMillis(snack.action ? DURATION_MS.action : DURATION_MS.plain).then((ms) => {
      if (!cancelled) timer = setTimeout(() => dismiss(snack.id), ms);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [snack, held, stays]);

  if (!snack) return null;

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.host, { paddingBottom: tabBarSpace }]}>
      <Animated.View
        key={snack.id}
        entering={FadeInDown.duration(200)}
        exiting={FadeOutDown.duration(150)}
        accessibilityLiveRegion="polite"
        onTouchStart={() => setHeldId(snack.id)}
        onTouchEnd={() => setHeldId(null)}
        onTouchCancel={() => setHeldId(null)}
        style={[styles.bar, { backgroundColor: colors.header }]}
      >
        <Text style={[type.body, styles.message, { color: colors.onHeader }]}>{snack.message}</Text>
        {snack.action && (
          <Pressable
            accessibilityRole="button"
            hitSlop={spacing.sm}
            style={styles.action}
            onPress={() => {
              snack.action?.onPress();
              dismiss(snack.id);
            }}
          >
            <Text style={[type.label, { color: colors.headerAccent }]}>
              {snack.action.label}
            </Text>
          </Pressable>
        )}
        {stays && <IconButton icon="close" label="Dismiss" color={colors.onHeader} onPress={() => dismiss(snack.id)} />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { justifyContent: "flex-end", paddingHorizontal: spacing.lg },
  bar: {
    minHeight: touchTarget,
    borderRadius: radius.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
  },
  message: { flex: 1, paddingVertical: spacing.md },
  action: { minHeight: touchTarget, justifyContent: "center", paddingHorizontal: spacing.md },
});
