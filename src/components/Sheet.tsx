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
  type GestureResponderEvent,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { motion, radius, spacing, type, useColors } from "@/theme";

// Bottom sheet, after AfterWord's. Only the handle and title row drag it, so scrolling the
// content up never closes it. Rides above the keyboard frame by frame.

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
    progress.set(reduceMotion ? 1 : withTiming(1, { duration: motion.sheetOpen, easing: Easing.out(Easing.cubic) }));

  useEffect(() => {
    if (open) {
      clearTimeout(closing.current);
      closing.current = undefined;
      return;
    }
    if (!mounted || closing.current) return;
    const ms = reduceMotion ? 0 : motion.sheetClose;
    progress.set(withTiming(0, { duration: ms, easing: Easing.in(Easing.cubic) }));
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

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value }));
  const panel = useAnimatedStyle(() => {
    const lift = Math.max(keyboard.height.value - insets.bottom, 0);
    return {
      transform: [{ translateY: (1 - progress.value) * height.value - lift }],
      maxHeight: window.height - insets.top - spacing.sm - lift,
    };
  });

  // Drag the handle or title: the sheet follows the finger, then closes or springs back.
  const start = useRef({ y: 0, time: 0 });
  const springBack = () => progress.set(withSpring(1, { overshootClamping: true }));
  const onDragEnd = ({ nativeEvent }: GestureResponderEvent) => {
    const distance = nativeEvent.pageY - start.current.y;
    const speed = distance / Math.max(nativeEvent.timestamp - start.current.time, 1);
    if (distance > height.get() / 3 || (distance > 20 && speed > 0.5)) onClose();
    else springBack();
  };

  if (!mounted) return null;

  const body = (
    <View style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, backdrop]} />
      <Pressable accessibilityLabel="Close" accessibilityRole="button" style={styles.flex} onPress={onClose} />
      <Animated.View
        accessibilityViewIsModal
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
        <View
          style={styles.header}
          onStartShouldSetResponder={() => true}
          onResponderGrant={({ nativeEvent }) => {
            start.current = { y: nativeEvent.pageY, time: nativeEvent.timestamp };
          }}
          onResponderMove={({ nativeEvent }) =>
            progress.set(1 - Math.max(nativeEvent.pageY - start.current.y, 0) / height.get())
          }
          onResponderRelease={onDragEnd}
          onResponderTerminate={springBack}
        >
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
      {body}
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
