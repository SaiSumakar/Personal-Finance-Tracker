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
import { haptics } from "@/features/settings/haptics";
import { spacing, tabBar, useColors, type Palette } from "@/theme";

// Ported from AfterWord's FloatingTabBar; icons and colors follow Trace's theme.

const ICONS: Record<string, IconName> = { index: "home", activity: "activity", insights: "insights", settings: "settings" };

const innerRadius = tabBar.radius - tabBar.padding;
const GLIDE = { duration: 350, dampingRatio: 0.85 };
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

  // The highlight is one view that glides to the focused tab.
  const [barWidth, setBarWidth] = useState(0);
  const tabWidth = Math.max(barWidth - tabBar.padding * 2, 0) / state.routes.length;
  const position = useSharedValue(state.index);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    position.set(reduceMotion ? state.index : withSpring(state.index, GLIDE));
  }, [position, state.index, reduceMotion]);
  const glide = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * tabWidth }] }));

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
        <Animated.View style={[styles.highlight, { width: tabWidth, backgroundColor: colors.accentSoft }, glide]} />
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const { options } = descriptors[route.key];

          const onPress = () => {
            const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!isFocused && !event.defaultPrevented) {
              haptics.selection();
              navigateToTab(route.key);
            }
          };

          return (
            <Tab
              key={route.key}
              label={options.tabBarAccessibilityLabel ?? options.title ?? route.name}
              selected={isFocused}
              index={index}
              position={position}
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
 * One tab. Its icon is drawn twice, muted and accent, and the accent one fades in as the
 * highlight arrives, driven by the same spring, so colour and highlight land together.
 */
function Tab({
  label,
  selected,
  index,
  position,
  icon,
  colors,
  reduceMotion,
  onPress,
  onLongPress,
}: {
  label: string;
  selected: boolean;
  index: number;
  position: SharedValue<number>;
  icon: IconName;
  colors: Palette;
  reduceMotion: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const scale = useSharedValue(1);
  const active = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.abs(position.value - index)) }));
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
  highlight: {
    position: "absolute",
    top: tabBar.padding,
    bottom: tabBar.padding,
    left: tabBar.padding,
    borderRadius: innerRadius,
  },
  tab: {
    flex: 1,
    minHeight: tabBar.height - tabBar.padding * 2,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: innerRadius,
  },
});
