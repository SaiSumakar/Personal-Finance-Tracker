import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

import { Icon, type IconName } from "@/components/Icon";
import { radius, spacing, touchTarget, type, useColors } from "@/theme";

// Small shared controls, one look everywhere.

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: "filled" | "outline" | "danger";
  icon?: IconName;
  disabled?: boolean;
};

export function Button({ label, onPress, variant = "filled", icon, disabled = false }: ButtonProps) {
  const colors = useColors();
  const fg = variant === "filled" ? colors.onAccent : variant === "danger" ? colors.danger : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === "filled"
          ? { backgroundColor: colors.accent }
          : { borderColor: variant === "danger" ? colors.danger : colors.line, borderWidth: 1 },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.8 },
      ]}
    >
      {icon && <Icon name={icon} color={fg} size={20} />}
      <Text style={[type.label, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

type ChipProps = { label: string; selected?: boolean; onPress: () => void; color?: string; hint?: string };

/** A choice chip. `color` adds the category's note-color dot. */
export function Chip({ label, selected = false, onPress, color, hint }: ChipProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityHint={hint}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={[
        styles.chip,
        selected
          ? { backgroundColor: colors.ink, borderColor: colors.ink }
          : { backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      {color && <View style={[styles.dot, { backgroundColor: color }]} />}
      <Text numberOfLines={1} style={[type.label, { color: selected ? colors.surface : colors.ink }]}>
        {label}
      </Text>
    </Pressable>
  );
}

type SegmentedProps<T extends string> = {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

export function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  const colors = useColors();
  return (
    <View accessibilityRole="tablist" style={[styles.segmented, { backgroundColor: colors.ground, borderColor: colors.line }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1 }]}
          >
            <Text style={[type.label, { color: selected ? colors.ink : colors.inkMuted }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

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
};

export function ListRow({ title, subtitle, left, right, onPress, onLongPress }: RowProps) {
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
      {onPress && <Icon name="chevron" color={colors.inkMuted} size={18} />}
    </Pressable>
  );
}

/** A rounded group of rows with hairlines between them. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.groupWrap}>
      {title && <Text style={[type.label, styles.groupTitle, { color: colors.inkMuted }]}>{title}</Text>}
      <View style={[styles.group, { borderColor: colors.line, backgroundColor: colors.line }]}>{children}</View>
    </View>
  );
}

/** A surface card with an optional title row (title left, `action` right). */
export function Card({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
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
    minHeight: touchTarget,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  chip: {
    minHeight: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    maxWidth: 200,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  bigDot: { width: 14, height: 14, borderRadius: 7 },
  segmented: { flexDirection: "row", borderRadius: radius.md, padding: 3, borderWidth: 1 },
  segment: { flex: 1, minHeight: 40, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  field: { gap: spacing.xs },
  input: { minHeight: touchTarget, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowText: { flex: 1, gap: 2 },
  card: { marginHorizontal: spacing.lg, marginBottom: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, gap: spacing.md },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  groupWrap: { marginHorizontal: spacing.lg, marginBottom: spacing.xl, gap: spacing.sm },
  groupTitle: { textTransform: "uppercase", letterSpacing: 0.6 },
  group: { borderRadius: radius.lg, borderWidth: 1, overflow: "hidden", gap: StyleSheet.hairlineWidth },
});
