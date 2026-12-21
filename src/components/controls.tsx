import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
} from "react-native";
import Animated from "react-native-reanimated";

import { Icon, type IconName } from "@/components/Icon";
import { useLiquidPill } from "@/components/useLiquidPill";
import { card, cardGap, controlHeight, radius, spacing, strong, touchTarget, type, useColors } from "@/theme";

// Small shared controls, one look everywhere.

type ButtonProps = {
  label: string;
  onPress: () => void;
  /** filled: the one main action. tonal: a secondary action. outline: neutral. danger: destructive. dangerFilled: the final, irreversible step. */
  variant?: "filled" | "tonal" | "outline" | "danger" | "dangerFilled";
  icon?: IconName;
  disabled?: boolean;
  /** Shows a spinner in place of the icon and ignores presses. */
  busy?: boolean;
  /** 36 high (48 to touch), for a button inside a row. */
  small?: boolean;
  accessibilityLabel?: string;
};

export function Button({ label, onPress, variant = "filled", icon, disabled = false, busy = false, small = false, accessibilityLabel }: ButtonProps) {
  const colors = useColors();
  const look = {
    filled: { bg: colors.accent, fg: colors.onAccent, border: colors.accent },
    tonal: { bg: colors.accentSoft, fg: colors.accent, border: colors.accentSoft },
    outline: { bg: "transparent", fg: colors.ink, border: colors.line },
    danger: { bg: "transparent", fg: colors.danger, border: colors.line },
    // check-theme holds danger on surface to 4.5:1, so surface on danger reads as well.
    dangerFilled: { bg: colors.danger, fg: colors.surface, border: colors.danger },
  }[variant];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      hitSlop={small ? { top: 6, bottom: 6 } : undefined}
      android_ripple={{ color: variant === "filled" || variant === "dangerFilled" ? look.fg + "33" : colors.track, foreground: true }}
      style={({ pressed }) => [
        styles.button,
        small && styles.smallButton,
        { backgroundColor: look.bg, borderColor: look.border },
        disabled && !busy && styles.disabled,
        pressed && Platform.OS === "ios" && styles.pressed,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={look.fg} /> : icon && <Icon name={icon} color={look.fg} size={20} />}
      <Text numberOfLines={1} style={[styles.buttonLabel, small && type.label, small && strong, { color: look.fg }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The quietest action: words only, still 48 high. Muted, or accent for the one that says yes. */
export function TextButton({ label, onPress, accent = false, accessibilityLabel }: { label: string; onPress: () => void; accent?: boolean; accessibilityLabel?: string }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      android_ripple={{ color: colors.track, foreground: true }}
      style={({ pressed }) => [styles.textButton, pressed && Platform.OS === "ios" && styles.pressed]}
    >
      <Text style={[type.label, strong, { color: accent ? colors.accent : colors.inkMuted }]}>{label}</Text>
    </Pressable>
  );
}

type IconButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  onPressOut?: () => void;
  color?: string;
  tone?: "plain" | "tonal";
};

/** A round 48dp button holding one icon, e.g. close or delete in a sheet header. */
export function IconButton({ icon, label, onPress, onLongPress, onPressOut, color, tone = "plain" }: IconButtonProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressOut={onPressOut}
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

/** A title between back and forward arrows (a month, a period). Forward dims when `canNext` is false. */
export function Stepper({
  title,
  onPrev,
  onNext,
  canNext = true,
  prevLabel,
  nextLabel,
}: {
  title: string;
  onPrev: () => void;
  onNext: () => void;
  canNext?: boolean;
  prevLabel: string;
  nextLabel: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.stepper}>
      <View style={styles.flip}>
        <IconButton icon="chevron" label={prevLabel} onPress={onPrev} color={colors.ink} />
      </View>
      <Text accessibilityRole="header" style={[type.title, { color: colors.ink }]}>
        {title}
      </Text>
      <View style={{ opacity: canNext ? 1 : 0.3 }} pointerEvents={canNext ? "auto" : "none"}>
        <IconButton icon="chevron" label={nextLabel} onPress={onNext} color={colors.ink} />
      </View>
    </View>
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
      {color && <Dot color={color} size={10} />}
      <Text numberOfLines={1} style={[type.label, styles.chipLabel, { color: selected ? colors.accent : colors.ink }, selected && strong]}>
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

const SEGMENT_PAD = 4;

/** Pill tabs: one pill slides to the chosen option (see useLiquidPill). */
export function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const pill = useLiquidPill(index, Math.max(width - SEGMENT_PAD * 2, 0) / options.length, SEGMENT_PAD);

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.segmented, { backgroundColor: colors.track }]}
    >
      {width > 0 && <Animated.View style={[styles.pill, { backgroundColor: colors.accentSoft }, pill.style]} />}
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
            <Text numberOfLines={1} style={[type.label, { color: selected ? colors.accent : colors.inkMuted }, selected && strong]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Placeholder, selection and cursor colors every text input shares. */
export function useInputColors() {
  const colors = useColors();
  return { placeholderTextColor: colors.inkMuted, selectionColor: colors.accent, cursorColor: colors.accent };
}

/** A muted label over a control or a group of chips. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      <Text style={[type.label, { color: colors.inkMuted }]}>{label}</Text>
      {children}
    </View>
  );
}

type FieldProps = TextInputProps & { label: string; error?: string };

export function TextField({ label, error, style, ...input }: FieldProps) {
  const colors = useColors();
  const inputColors = useInputColors();
  return (
    <View style={styles.textField}>
      <Text style={[type.label, { color: colors.inkMuted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        {...inputColors}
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

/** An uppercase heading over a group of rows or a block of controls. */
export function SectionTitle({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const colors = useColors();
  return <Text style={[type.label, styles.sectionTitle, { color: colors.inkMuted }, style]}>{children}</Text>;
}

type RowProps = {
  title: string;
  subtitle?: string;
  /** The subtitle asks for action: amber with an icon, and never cut short. */
  warning?: boolean;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  /** The trailing arrow on tappable rows; lists where every row opens something leave it off. */
  chevron?: boolean;
  /** Makes the whole row an on/off switch that `onPress` flips. */
  on?: boolean;
};

export function ListRow({ title, subtitle, warning = false, left, right, onPress, onLongPress, chevron = true, on }: RowProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={on !== undefined ? "switch" : onPress ? "button" : undefined}
      accessibilityState={on !== undefined ? { checked: on } : undefined}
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
          <View style={styles.subtitle}>
            {warning && (
              <View style={styles.subtitleIcon}>
                <Icon name="warning" color={colors.warning} size={16} />
              </View>
            )}
            <Text numberOfLines={warning ? undefined : 2} style={[type.label, styles.subtitleText, { color: warning ? colors.warning : colors.inkMuted }]}>
              {subtitle}
            </Text>
          </View>
        ) : null}
      </View>
      {right}
      {on !== undefined && (
        // The row takes the tap and speaks for it; this only shows the state.
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Switch value={on} trackColor={{ false: colors.line, true: colors.accent }} thumbColor={on ? colors.onAccent : colors.inkMuted} />
        </View>
      )}
      {onPress && chevron && on === undefined && <Icon name="chevron" color={colors.inkMuted} size={18} />}
    </Pressable>
  );
}

/** A rounded group of rows with hairlines between them. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.groupWrap}>
      {title && <SectionTitle>{title}</SectionTitle>}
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

/** A category's or account's color as a round dot. */
export function Dot({ color, size = 14 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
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
  smallButton: { minHeight: 36, paddingHorizontal: spacing.lg },
  buttonLabel: { fontSize: 15, lineHeight: 20, fontWeight: "600", letterSpacing: 0.1 },
  textButton: { minHeight: touchTarget, paddingHorizontal: spacing.md, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.75 },
  iconButton: { width: touchTarget, height: touchTarget, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  flip: { transform: [{ scaleX: -1 }] },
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
  // A long label is cut short instead of pushing the icon out.
  chipLabel: { flexShrink: 1 },
  segmented: { flexDirection: "row", borderRadius: radius.pill, padding: SEGMENT_PAD },
  pill: { position: "absolute", top: SEGMENT_PAD, bottom: SEGMENT_PAD, borderRadius: radius.pill },
  segment: { flex: 1, minHeight: 40, paddingHorizontal: spacing.sm, alignItems: "center", justifyContent: "center" },
  field: { gap: spacing.sm },
  textField: { gap: spacing.xs },
  input: { minHeight: controlHeight, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  sectionTitle: { textTransform: "uppercase", letterSpacing: 0.6 },
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowText: { flex: 1, gap: 2 },
  subtitle: { flexDirection: "row", gap: spacing.xs },
  subtitleIcon: { marginTop: 1 },
  subtitleText: { flexShrink: 1 },
  // Filled, no outline: the surface against the ground is the edge.
  card: { ...card, gap: cardGap },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  groupWrap: { marginHorizontal: spacing.lg, marginBottom: spacing.xl, gap: spacing.sm },
  group: { borderRadius: radius.xl, overflow: "hidden", gap: StyleSheet.hairlineWidth },
});
