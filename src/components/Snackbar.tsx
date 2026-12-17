import { useEffect } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { create } from "zustand";

import { useTabBarSpace } from "@/components/FloatingTabBar";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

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

const DURATION_MS = 4000;

/** Render once, at the root. */
export function SnackbarHost() {
  const snack = useSnackbarStore((s) => s.snack);
  const colors = useColors();
  const tabBarSpace = useTabBarSpace();

  useEffect(() => {
    if (!snack) return;
    const timer = setTimeout(() => dismiss(snack.id), DURATION_MS);
    return () => clearTimeout(timer);
  }, [snack]);

  if (!snack) return null;

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.host, { paddingBottom: tabBarSpace }]}>
      <Animated.View
        key={snack.id}
        entering={FadeInDown.duration(200)}
        exiting={FadeOutDown.duration(150)}
        accessibilityLiveRegion="polite"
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
