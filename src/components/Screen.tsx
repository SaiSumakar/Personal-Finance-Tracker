import { router } from "expo-router";
import type { ReactNode } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTabBarSpace } from "@/components/FloatingTabBar";
import { Icon } from "@/components/Icon";
import { fabSize, radius, spacing, touchTarget, type, useColors } from "@/theme";

type Props = {
  title: string;
  /** Shows the Add entry point: a title-row button on iOS, a FAB on Android. */
  showAdd?: boolean;
  children?: ReactNode;
};

const openAdd = () => router.push("/add");

export function Screen({ title, showAdd = false, children }: Props) {
  const colors = useColors();
  const { top } = useSafeAreaInsets();
  const ios = Platform.OS === "ios";
  const tabBarSpace = useTabBarSpace();

  return (
    <View style={[styles.root, { backgroundColor: colors.ground }]}>
      <ScrollView contentContainerStyle={{ paddingTop: top + spacing.sm, paddingBottom: tabBarSpace + fabSize + spacing.lg }}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[type.balance, { color: colors.ink }]}>
            {title}
          </Text>
          {showAdd && ios && (
            <Pressable accessibilityRole="button" accessibilityLabel="Add transaction" onPress={openAdd} style={styles.iosAdd}>
              <Icon name="add" color={colors.accent} size={26} />
            </Pressable>
          )}
        </View>
        {children}
      </ScrollView>
      {/* Content scrolls under the status bar; this keeps the clock readable over it. */}
      <View pointerEvents="none" style={[styles.statusBar, { height: top, backgroundColor: colors.ground }]} />
      {showAdd && !ios && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add transaction"
          android_ripple={{ color: colors.onAccent, borderless: false }}
          onPress={openAdd}
          style={[styles.fab, { backgroundColor: colors.accent, bottom: tabBarSpace }]}
        >
          <Icon name="add" color={colors.onAccent} size={28} />
        </Pressable>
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
