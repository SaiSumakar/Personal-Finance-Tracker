import { router, useScrollToTop } from "expo-router";
import { useMemo, useRef, type ComponentRef, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTabBarSpace } from "@/components/FloatingTabBar";
import { HeaderAdd } from "@/components/HeaderAdd";
import { Icon } from "@/components/Icon";
import { fabSize, motion, radius, spacing, touchTarget, type, useColors } from "@/theme";

type Props = {
  title: string;
  /** Shows the Add entry point: a title-row button on iOS, a FAB on Android. */
  showAdd?: boolean;
  /** Called while scrolling within three screens of the end, once until the page grows: the time to draw more. */
  onNearEnd?: () => void;
  children?: ReactNode;
};

const openAdd = () => router.push("/add");

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
/** The Add button dips under the finger like the tabs below it. */
const FAB_PRESSED_SCALE = 0.92;

/** A tab's page. Tapping the tab again while it is open scrolls back to the top. */
export function Screen({ title, showAdd = false, onNearEnd, children }: Props) {
  const colors = useColors();
  const { top } = useSafeAreaInsets();
  const ios = Platform.OS === "ios";
  const tabBarSpace = useTabBarSpace();
  const reduceMotion = useReducedMotion();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const fabScale = useSharedValue(1);
  const fabPress = useAnimatedStyle(() => ({ transform: [{ scale: fabScale.get() }] }));
  const dip = (to: number) => {
    if (!reduceMotion) fabScale.set(withSpring(to, motion.press));
  };
  useScrollToTop(
    useMemo(() => ({ current: { scrollToTop: () => scroll.current?.scrollTo({ y: 0, animated: !reduceMotion }) } }), [reduceMotion]),
  );

  // The height onNearEnd was last called for: scroll events keep coming while what it adds is drawn.
  const askedAt = useRef(0);
  const onScroll = ({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const near = contentSize.height - contentOffset.y - layoutMeasurement.height < layoutMeasurement.height * 3;
    if (near && askedAt.current !== contentSize.height) onNearEnd?.();
    askedAt.current = near ? contentSize.height : 0;
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.ground }]}>
      <ScrollView
        ref={scroll}
        onScroll={onNearEnd && onScroll}
        scrollEventThrottle={100}
        contentContainerStyle={{ paddingTop: top + spacing.sm, paddingBottom: tabBarSpace + fabSize + spacing.lg }}
      >
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[type.balance, { color: colors.ink }]}>
            {title}
          </Text>
          {showAdd && ios && (
            <View style={styles.iosAdd}>
              <HeaderAdd label="Add transaction" onPress={openAdd} size={26} />
            </View>
          )}
        </View>
        {children}
      </ScrollView>
      {/* Content scrolls under the status bar; this keeps the clock readable over it. */}
      <View pointerEvents="none" style={[styles.statusBar, { height: top, backgroundColor: colors.ground }]} />
      {showAdd && !ios && (
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Add transaction"
          android_ripple={{ color: colors.onAccent, borderless: false }}
          onPress={openAdd}
          onPressIn={() => dip(FAB_PRESSED_SCALE)}
          onPressOut={() => dip(1)}
          style={[styles.fab, { backgroundColor: colors.accent, bottom: tabBarSpace }, fabPress]}
        >
          <Icon name="add" color={colors.onAccent} size={28} />
        </AnimatedPressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  statusBar: { position: "absolute", top: 0, left: 0, right: 0 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  iosAdd: { width: touchTarget, height: touchTarget, alignItems: "center", justifyContent: "center" },
  fab: {
    position: "absolute",
    right: spacing.lg,
    width: fabSize,
    height: fabSize,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    overflow: "hidden",
  },
});
