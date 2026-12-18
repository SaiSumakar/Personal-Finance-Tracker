import { useEffect, useState } from "react";
import { StyleSheet, View, type DimensionValue } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { radius, spacing, useColors } from "@/theme";

// Placeholders shaped like the content that is coming. They wait a moment before showing,
// so a fast load (the usual case on a local database) never flickers.

const SHOW_AFTER_MS = 180;

/** One grey block that breathes while loading. */
export function Bone({ width = "100%", height = 14, round = false }: { width?: DimensionValue; height?: number; round?: boolean }) {
  const colors = useColors();
  return <View style={{ width, height, borderRadius: round ? radius.pill : radius.sm, backgroundColor: colors.track }} />;
}

/** Wraps bones: waits, fades in, then pulses gently (still when reduced motion is on). */
export function Skeleton({
  children,
  label = "Loading",
  immediate = false,
}: {
  children: React.ReactNode;
  label?: string;
  /** Show at once: for content that was just hidden because its inputs changed. */
  immediate?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [visible, setVisible] = useState(immediate);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (immediate) return;
    const timer = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [immediate]);
  useEffect(() => {
    if (!visible || reduceMotion) return;
    pulse.set(withRepeat(withTiming(0.45, { duration: 800, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [visible, reduceMotion, pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));

  if (!visible) return null;
  return (
    // Immediate skeletons replace content that was just on screen, so they appear at full strength.
    <Animated.View entering={immediate ? undefined : FadeIn.duration(150)} accessible accessibilityLabel={label} accessibilityRole="progressbar">
      <Animated.View style={style}>{children}</Animated.View>
    </Animated.View>
  );
}

/** A card-shaped placeholder: a title bar and `lines` of text. */
export function CardSkeleton({ lines = 3, tall }: { lines?: number; tall?: number }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <Bone width="45%" height={18} />
      {tall ? <Bone height={tall} /> : null}
      {Array.from({ length: lines }, (_, i) => (
        <Bone key={i} width={i === lines - 1 ? "60%" : "100%"} />
      ))}
    </View>
  );
}

/** A list of transaction-like rows. */
export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  const colors = useColors();
  return (
    <View style={[styles.group, { backgroundColor: colors.surface }]}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          <Bone width={14} height={14} round />
          <View style={styles.rowText}>
            <Bone width={`${50 + ((i * 17) % 30)}%`} />
            <Bone width="35%" height={10} />
          </View>
          <Bone width={64} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.lg, marginBottom: spacing.md, padding: spacing.lg, borderRadius: radius.xl, gap: spacing.md },
  group: { marginHorizontal: spacing.lg, marginBottom: spacing.lg, borderRadius: radius.xl, paddingVertical: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 56 },
  rowText: { flex: 1, gap: spacing.sm },
});
