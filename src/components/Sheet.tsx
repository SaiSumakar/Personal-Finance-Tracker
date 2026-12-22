import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import {
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  KeyboardState,
  type LayoutAnimationFunction,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { ease } from "@/components/motion";

import { motion, radius, spacing, type, useColors } from "@/theme";

// Bottom sheet, after AfterWord's. Only the handle and title row drag it, so scrolling the
// content up never closes it. Rides above the keyboard frame by frame.

/** A release faster than this (points per second, downward) closes the sheet however far it moved. */
const FLING_SPEED = 500;

type Props = {
  /** Controlled: false plays the close animation, then `onClosed` runs. */
  open: boolean;
  /** Backdrop, drag, Back or a close button asked to close: set `open` to false. */
  onClose: () => void;
  onClosed?: () => void;
  title?: string;
  /** Beside the title, e.g. a delete or close button. */
  headerRight?: ReactNode;
  /** Pinned under the scrolling content, e.g. the Save button. */
  footer?: ReactNode;
  /** Fixed share of the screen height instead of fitting the content. */
  heightFraction?: number;
  /**
   * Drawn in place (for a route that is itself a transparent modal) instead of in a Modal.
   * Needed for sheets with text inputs: the keyboard is tracked in the main window only.
   */
  inline?: boolean;
  children: ReactNode;
};

export function Sheet({ open, onClose, onClosed, title, headerRight, footer, heightFraction, inline, children }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const keyboard = useAnimatedKeyboard();

  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  // 0 hidden, 1 open: drives both the panel and the backdrop.
  const progress = useSharedValue(0);
  const height = useSharedValue(window.height);
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const finished = useEffectEvent(() => onClosed?.());

  const show = () =>
    progress.set(reduceMotion ? 1 : withTiming(1, { duration: motion.sheetOpen, easing: ease.drawer }));

  useEffect(() => {
    if (open) {
      clearTimeout(closing.current);
      closing.current = undefined;
      return;
    }
    if (!mounted || closing.current) return;
    const ms = reduceMotion ? 0 : motion.sheetClose;
    progress.set(withTiming(0, { duration: ms, easing: ease.in }));
    closing.current = setTimeout(() => {
      closing.current = undefined;
      setMounted(false);
      finished();
    }, ms);
  }, [open, mounted, progress, reduceMotion]);

  useEffect(() => () => clearTimeout(closing.current), []);

  // A Modal gets Back through onRequestClose; an inline sheet listens itself.
  useEffect(() => {
    if (!inline || !mounted) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [inline, mounted, onClose]);

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const panel = useAnimatedStyle(() => {
    const lift = Math.max(keyboard.height.get() - insets.bottom, 0);
    return {
      transform: [{ translateY: (1 - progress.get()) * height.get() - lift }],
      maxHeight: window.height - insets.top - spacing.sm - lift,
    };
  });

  // Drag the handle or title: the sheet follows the finger on the UI thread, then closes or springs back.
  const drag = usePanGesture({
    onUpdate: (e) => {
      "worklet";
      progress.set(1 - Math.max(e.translationY, 0) / height.get());
    },
    onDeactivate: (e) => {
      "worklet";
      const far = e.translationY > height.get() / 3 || (e.translationY > 20 && e.velocityY > FLING_SPEED);
      if (far && !e.canceled) scheduleOnRN(onClose);
      else progress.set(withSpring(1, { overshootClamping: true }));
    },
  });

  // Content that changes height while open (more chips, a question): the panel glides to its new size.
  // Only fully open with the keyboard still: opening, dragging and the keyboard move the panel themselves.
  const resize: LayoutAnimationFunction = (values) => {
    "worklet";
    const moving = keyboard.state.get() === KeyboardState.OPENING || keyboard.state.get() === KeyboardState.CLOSING;
    const glide = !reduceMotion && !moving && progress.get() === 1;
    const to = (value: number) => withTiming(value, { duration: glide ? motion.change : 0, easing: ease.out });
    return {
      initialValues: { originY: values.currentOriginY, height: values.currentHeight },
      animations: { originY: to(values.targetOriginY), height: to(values.targetHeight) },
    };
  };

  if (!mounted) return null;

  const body = (
    <View style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, backdrop]} />
      <Pressable accessibilityLabel="Close" accessibilityRole="button" style={styles.flex} onPress={onClose} />
      <Animated.View
        accessibilityViewIsModal
        layout={resize}
        onLayout={(event) => {
          height.set(event.nativeEvent.layout.height);
          if (open && !closing.current) show();
        }}
        style={[
          styles.panel,
          { backgroundColor: colors.surface, paddingBottom: insets.bottom },
          heightFraction ? { height: Math.round(window.height * heightFraction) } : null,
          panel,
        ]}
      >
        {/* Continues the panel below its edge, so no gap shows while it springs or rides the keyboard. */}
        <View style={[styles.skirt, { backgroundColor: colors.surface }]} />
        <GestureDetector gesture={drag}>
          <View style={styles.header}>
            <View style={[styles.handle, { backgroundColor: colors.line }]} />
            {(title || headerRight) && (
              <View style={styles.titleRow}>
                <Text accessibilityRole="header" numberOfLines={1} style={[type.title, styles.flex, { color: colors.ink }]}>
                  {title}
                </Text>
                {headerRight}
              </View>
            )}
          </View>
        </GestureDetector>
        <ScrollView
          style={heightFraction ? styles.flex : styles.fit}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          {children}
        </ScrollView>
        {/* Opaque, with an edge: content scrolled up to it must never show through or seem to go on beneath the button. */}
        {footer && <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.line }]}>{footer}</View>}
      </Animated.View>
    </View>
  );

  if (inline) return <View style={StyleSheet.absoluteFill}>{body}</View>;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* A Modal is its own window: gestures in it need their own root. */}
      <GestureHandlerRootView style={styles.flex}>{body}</GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  flex: { flex: 1 },
  fit: { flexGrow: 0, flexShrink: 1 },
  panel: { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  skirt: { position: "absolute", top: "100%", left: 0, right: 0, height: 400 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: spacing.sm },
  handle: { alignSelf: "center", width: 36, height: 4, borderRadius: radius.pill },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 40 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.lg },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
});
