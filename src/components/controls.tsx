import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";

import { Icon, type IconName } from "@/components/Icon";
import { controlHeight, motion, radius, spacing, touchTarget, type, useColors } from "@/theme";

// Small shared controls, one look everywhere.

type ButtonProps = {
  label: string;
  onPress: () => void;
  /** filled: the one main action. tonal: a secondary action. outline: neutral. danger: destructive. */
  variant?: "filled" | "tonal" | "outline" | "danger";
  icon?: IconName;
  disabled?: boolean;
  /** Shows a spinner in place of the icon and ignores presses. */
  busy?: boolean;
};

export function Button({ label, onPress, variant = "filled", icon, disabled = false, busy = false }: ButtonProps) {
  const colors = useColors();
  const look = {
    filled: { bg: colors.accent, fg: colors.onAccent, border: colors.accent },
    tonal: { bg: colors.accentSoft, fg: colors.accent, border: colors.accentSoft },
    outline: { bg: "transparent", fg: colors.ink, border: colors.line },
    danger: { bg: "transparent", fg: colors.danger, border: colors.line },
  }[variant];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      android_ripple={{ color: variant === "filled" ? colors.onAccent + "33" : colors.track, foreground: true }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: look.bg, borderColor: look.border },
        disabled && !busy && styles.disabled,
        pressed && Platform.OS === "ios" && styles.pressed,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={look.fg} /> : icon && <Icon name={icon} color={look.fg} size={20} />}
      <Text numberOfLines={1} style={[styles.buttonLabel, { color: look.fg }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A round 48dp button holding one icon, e.g. close or delete in a sheet header. */
export function IconButton({ icon, label, onPress, color, tone = "plain" }: { icon: IconName; label: string; onPress: () => void; color?: string; tone?: "plain" | "tonal" }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: colors.track, borderless: true, radius: touchTarget / 2 }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconButton,
        tone === "tonal" && { backgroundColor: colors.track },
        pressed && Platform.OS === "ios" && styles.pressed,
      ]}
    >
      <Icon name={icon} color={color ?? colors.inkMuted} size={22} />
    </Pressable>
  );
}

type ChipProps = { label: string; selected?: boolean; onPress: () => void; color?: string; hint?: string; icon?: IconName };

/** A choice chip. `color` adds the category's note-color dot. */
export function Chip({ label, selected = false, onPress, color, hint, icon }: ChipProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityHint={hint}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      android_ripple={{ color: colors.track, foreground: true }}
      style={[
        styles.chip,
        selected
          ? { backgroundColor: colors.accentSoft, borderColor: colors.accent }
          : { backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      {color && <View style={[styles.dot, { backgroundColor: color }]} />}
      <Text numberOfLines={1} style={[type.label, { color: selected ? colors.accent : colors.ink }, selected && styles.strong]}>
        {label}
      </Text>
      {icon && <Icon name={icon} color={selected ? colors.accent : colors.inkMuted} size={16} />}
    </Pressable>
  );
}

type SegmentedProps<T extends string> = {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

/**
 * Pill tabs. One pill slides to the chosen option; its leading edge runs ahead and the
 * trailing edge catches up, so it stretches and settles like a drop of liquid.
 */
export function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  const colors = useColors();
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segment = Math.max(width - SEGMENT_PAD * 2, 0) / options.length;
  const left = useSharedValue(index);
  const right = useSharedValue(index + 1);

  useEffect(() => {
    if (reduceMotion) {
      left.set(index);
      right.set(index + 1);
      return;
    }
    const forward = index >= left.get();
    left.set(withSpring(index, forward ? motion.trail : motion.lead));
    right.set(withSpring(index + 1, forward ? motion.lead : motion.trail));
  }, [index, left, right, reduceMotion]);

  const pill = useAnimatedStyle(() => ({
    left: SEGMENT_PAD + left.value * segment,
    width: Math.max(right.value - left.value, 0) * segment,
  }));

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.segmented, { backgroundColor: colors.track }]}
    >
      {width > 0 && <Animated.View style={[styles.pill, { backgroundColor: colors.accentSoft }, pill]} />}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={styles.segment}
          >
            <Text numberOfLines={1} style={[type.label, { color: selected ? colors.accent : colors.inkMuted }, selected && styles.strong]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const SEGMENT_PAD = 4;

type FieldProps = TextInputProps & { label: string; error?: string };

export function TextField({ label, error, style, ...input }: FieldProps) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      <Text style={[type.label, { color: colors.inkMuted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.inkMuted}
        style={[
          type.body,
          styles.input,
          { color: colors.ink, backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.line },
          style,
        ]}
        {...input}
      />
      {error && <Text style={[type.label, { color: colors.danger }]}>{error}</Text>}
    </View>
  );
}

type RowProps = {
  title: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  /** The trailing arrow on tappable rows; lists where every row opens something leave it off. */
  chevron?: boolean;
};

export function ListRow({ title, subtitle, left, right, onPress, onLongPress, chevron = true }: RowProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityActions={onLongPress ? [{ name: "longpress", label: "More actions" }] : undefined}
      onAccessibilityAction={onLongPress ? () => onLongPress() : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.ground : colors.surface }]}
    >
      {left}
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={[type.body, { color: colors.ink }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={2} style={[type.label, { color: colors.inkMuted }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {onPress && chevron && <Icon name="chevron" color={colors.inkMuted} size={18} />}
    </Pressable>
  );
}

/** A rounded group of rows with hairlines between them. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.groupWrap}>
      {title && <Text style={[type.label, styles.groupTitle, { color: colors.inkMuted }]}>{title}</Text>}
      <View style={[styles.group, { backgroundColor: colors.line }]}>{children}</View>
    </View>
  );
}

/** A surface card with an optional title row (title left, `action` right). */
export function Card({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      {(title || action) && (
        <View style={styles.cardHead}>
          {title && (
            <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
              {title}
            </Text>
          )}
          {action}
        </View>
      )}
      {children}
    </View>
  );
}

export function Dot({ color }: { color: string }) {
  return <View style={[styles.bigDot, { backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
  button: {
    minHeight: controlHeight,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    overflow: "hidden",
  },
  buttonLabel: { fontSize: 15, lineHeight: 20, fontWeight: "600", letterSpacing: 0.1 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.75 },
  iconButton: { width: touchTarget, height: touchTarget, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  chip: {
    minHeight: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    maxWidth: 220,
    overflow: "hidden",
  },
  strong: { fontWeight: "600" },
  dot: { width: 10, height: 10, borderRadius: 5 },
  bigDot: { width: 14, height: 14, borderRadius: 7 },
  segmented: { flexDirection: "row", borderRadius: radius.pill, padding: SEGMENT_PAD },
  pill: { position: "absolute", top: SEGMENT_PAD, bottom: SEGMENT_PAD, borderRadius: radius.pill },
  segment: { flex: 1, minHeight: 40, paddingHorizontal: spacing.sm, alignItems: "center", justifyContent: "center" },
  field: { gap: spacing.xs },
  input: { minHeight: controlHeight, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowText: { flex: 1, gap: 2 },
  // Filled, no outline: the surface against the ground is the edge.
  card: { marginHorizontal: spacing.lg, marginBottom: spacing.md, padding: spacing.lg, borderRadius: radius.xl, gap: spacing.md },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  groupWrap: { marginHorizontal: spacing.lg, marginBottom: spacing.xl, gap: spacing.sm },
  groupTitle: { textTransform: "uppercase", letterSpacing: 0.6 },
  group: { borderRadius: radius.xl, overflow: "hidden", gap: StyleSheet.hairlineWidth },
});
