import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View, useColorScheme } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconName } from "@/components/Icon";
import { motion, radius, spacing, tabBar, useColors, type Palette } from "@/theme";

// Ported from AfterWord's FloatingTabBar; icons and colors follow Trace's theme.

const ICONS: Record<string, IconName> = { index: "home", activity: "activity", insights: "insights", settings: "settings" };

const PRESS_SPRING = { duration: 220, dampingRatio: 0.7 };
const PRESSED_SCALE = 0.9;

const tabBarBottom = (insetBottom: number) => Math.max(insetBottom, tabBar.minBottom);

/** Distance from the screen bottom to just above the floating tab bar. */
export function useTabBarSpace() {
  const { bottom } = useSafeAreaInsets();
  return tabBarBottom(bottom) + tabBar.height + spacing.md;
}

export function FloatingTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const colors = useColors();
  const dark = useColorScheme() === "dark";

  // One pill, its two edges in tab units. The edge in the direction of travel leads and the
  // other trails, so the pill stretches toward the new tab and then settles: a liquid glide.
  const [barWidth, setBarWidth] = useState(0);
  const tabWidth = Math.max(barWidth - tabBar.padding * 2, 0) / state.routes.length;
  const left = useSharedValue(state.index);
  const right = useSharedValue(state.index + 1);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (reduceMotion) {
      left.set(state.index);
      right.set(state.index + 1);
      return;
    }
    const forward = state.index >= left.get();
    left.set(withSpring(state.index, forward ? motion.trail : motion.lead));
    right.set(withSpring(state.index + 1, forward ? motion.lead : motion.trail));
  }, [left, right, state.index, reduceMotion]);
  const glide = useAnimatedStyle(() => ({
    left: tabBar.padding + left.value * tabWidth,
    width: Math.max(right.value - left.value, 0) * tabWidth,
  }));

  return (
    <View style={[styles.position, { bottom: tabBarBottom(insets.bottom) }]} pointerEvents="box-none">
      <View
        accessibilityRole="tablist"
        onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
        style={[
          styles.bar,
          {
            backgroundColor: colors.surface,
            // Shadows barely show on a dark page, so the edge does the separating there.
            borderColor: colors.line,
            boxShadow: dark ? undefined : "0 4px 12px rgba(30, 42, 51, 0.12)",
          },
        ]}
      >
        {barWidth > 0 && <Animated.View style={[styles.highlight, { backgroundColor: colors.accentSoft }, glide]} />}
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const { options } = descriptors[route.key];

          const onPress = () => {
            const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          return (
            <Tab
              key={route.key}
              label={options.tabBarAccessibilityLabel ?? options.title ?? route.name}
              selected={isFocused}
              index={index}
              left={left}
              right={right}
              icon={ICONS[route.name] ?? "home"}
              colors={colors}
              reduceMotion={reduceMotion}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
            />
          );
        })}
      </View>
    </View>
  );
}

/**
 * One tab. Its icon is drawn twice, muted and accent; the accent one shows as much as the
 * pill covers this tab, so colour and pill move as one.
 */
function Tab({
  label,
  selected,
  index,
  left,
  right,
  icon,
  colors,
  reduceMotion,
  onPress,
  onLongPress,
}: {
  label: string;
  selected: boolean;
  index: number;
  left: SharedValue<number>;
  right: SharedValue<number>;
  icon: IconName;
  colors: Palette;
  reduceMotion: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const scale = useSharedValue(1);
  const active = useAnimatedStyle(() => ({
    opacity: Math.min(Math.max(Math.min(right.value, index + 1) - Math.max(left.value, index), 0), 1),
  }));
  const press = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  // A quick dip under the finger, so the tab answers before the screen changes.
  const dip = (to: number) => {
    if (!reduceMotion) scale.set(withSpring(to, PRESS_SPRING));
  };

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => dip(PRESSED_SCALE)}
      onPressOut={() => dip(1)}
      style={styles.tab}
    >
      <Animated.View style={press}>
        <Icon name={icon} color={colors.inkMuted} />
        <Animated.View style={[StyleSheet.absoluteFill, active]}>
          <Icon name={icon} color={colors.accent} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  position: { position: "absolute", left: tabBar.inset, right: tabBar.inset },
  bar: {
    flexDirection: "row",
    padding: tabBar.padding,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: tabBar.radius,
  },
  highlight: { position: "absolute", top: tabBar.padding, bottom: tabBar.padding, borderRadius: radius.pill },
  tab: {
    flex: 1,
    minHeight: tabBar.height - tabBar.padding * 2,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
});
