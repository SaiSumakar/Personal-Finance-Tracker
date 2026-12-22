import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, FadeInDown, FadeOutDown, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { create } from "zustand";

import { IconButton } from "@/components/controls";
import { useTabBarSpace } from "@/components/FloatingTabBar";
import { ease } from "@/components/motion";
import { fabSize, motion, radius, spacing, touchTarget, type, useColors } from "@/theme";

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
// person's "Time to take action" setting. A thin bar shows the time left.
const DURATION_MS = { action: 6000, plain: 5000 };
/** A sideways swipe past this many points, or a fling, sends the snackbar away. */
const SWIPE_DISTANCE = 96;
const SWIPE_SPEED = 800;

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
  // Share of the time left (the bar), and the sideways swipe.
  const left = useSharedValue(1);
  const x = useSharedValue(0);
  const { width } = useWindowDimensions();

  useEffect(() => {
    left.set(1);
    if (!snack || held || stays) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    void AccessibilityInfo.getRecommendedTimeoutMillis(snack.action ? DURATION_MS.action : DURATION_MS.plain).then((ms) => {
      if (cancelled) return;
      timer = setTimeout(() => dismiss(snack.id), ms);
      left.set(withTiming(0, { duration: ms, easing: Easing.linear }));
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [snack, held, stays, left]);

  useEffect(() => x.set(0), [snack?.id, x]);

  const id = snack?.id ?? 0;
  const swipe = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onUpdate: (e) => {
      "worklet";
      x.set(e.translationX);
    },
    onDeactivate: (e) => {
      "worklet";
      const away = Math.abs(e.translationX) > SWIPE_DISTANCE || Math.abs(e.velocityX) > SWIPE_SPEED;
      if (!away || e.canceled) {
        x.set(withSpring(0, motion.press));
        return;
      }
      const to = Math.sign(e.translationX || e.velocityX) * width;
      x.set(withTiming(to, { duration: motion.change, easing: ease.out }, (done) => done && scheduleOnRN(dismiss, id)));
    },
  });
  const swiped = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
    opacity: 1 - Math.min(Math.abs(x.value) / width, 1),
  }));
  const timeLeft = useAnimatedStyle(() => ({ transform: [{ scaleX: left.value }] }));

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
      >
        <GestureDetector gesture={swipe}>
          <Animated.View style={[styles.bar, { backgroundColor: colors.header }, swiped]}>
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
            {!stays && (
              <Animated.View
                importantForAccessibility="no"
                accessibilityElementsHidden
                style={[styles.timeLeft, { backgroundColor: colors.onHeader }, timeLeft]}
              />
            )}
          </Animated.View>
        </GestureDetector>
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
    overflow: "hidden",
  },
  timeLeft: { position: "absolute", left: 0, right: 0, bottom: 0, height: 3, opacity: 0.4, transformOrigin: "left" },
  message: { flex: 1, paddingVertical: spacing.md },
  action: { minHeight: touchTarget, justifyContent: "center", paddingHorizontal: spacing.md },
});
