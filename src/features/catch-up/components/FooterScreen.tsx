import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { spacing, useColors } from "@/theme";

/** A pushed screen that scrolls, with its main button pinned below and kept above the keyboard. */
export function FooterScreen({ footer, children }: { footer?: ReactNode; children: ReactNode }) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const keyboard = useAnimatedKeyboard();
  const lift = useAnimatedStyle(() => ({ paddingBottom: Math.max(keyboard.height.value, bottom) }));
  return (
    <Animated.View style={[styles.root, { backgroundColor: colors.ground }, lift]}>
      <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {/* Opaque, with an edge: rows scrolled up to it must never show through or seem to go on beneath the button. */}
      {footer && <View style={[styles.footer, { backgroundColor: colors.ground, borderTopColor: colors.line }]}>{footer}</View>}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingTop: spacing.md, paddingBottom: spacing.lg },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
});
