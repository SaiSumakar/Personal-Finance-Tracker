import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { SnackbarHost } from "@/components/Snackbar";
import { AskHost } from "@/features/repeating/components/AskSheet";
import { DatabaseErrorScreen } from "@/features/startup/DatabaseErrorScreen";
import { initializeContainer } from "@/di/container";
import { bumpLedger } from "@/features/ledger/ledger.store";
import { promptForApkOnLaunch } from "@/features/settings/app-update";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { useColors } from "@/theme";

void SplashScreen.preventAutoHideAsync();

type Boot = { state: "loading" } | { state: "ready" } | { state: "error"; error: unknown };

export default function RootLayout() {
  const colors = useColors();
  const [boot, setBoot] = useState<Boot>({ state: "loading" });

  // State is only set after the async work, never synchronously inside the effect.
  const start = useCallback(() => {
    initializeContainer()
      .then(() => useSettingsStore.getState().load())
      .then(() => {
        setBoot({ state: "ready" });
        // After boot: it needs the settings, and must never hold up the first screen.
        promptForApkOnLaunch().catch(() => {});
      })
      .catch((error: unknown) => setBoot({ state: "error", error }));
  }, []);

  useEffect(start, [start]);

  // Screens work out "today" when they load, so reload when the app comes back and at each local midnight.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const armMidnight = () => {
      clearTimeout(timer);
      const now = new Date();
      // A second past midnight, so the timer can't fire on the old day.
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() + 1000;
      timer = setTimeout(() => {
        bumpLedger();
        armMidnight();
      }, midnight - now.getTime());
    };
    armMidnight();
    // A phone asleep past midnight misses the timer: resuming reloads and sets it again.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      bumpLedger();
      armMidnight();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  const retry = () => {
    setBoot({ state: "loading" });
    start();
  };

  useEffect(() => {
    if (boot.state !== "loading") void SplashScreen.hideAsync();
  }, [boot.state]);

  if (boot.state === "loading") return null;
  // Never render the app on top of a database that failed to open or migrate.
  if (boot.state === "error") return <DatabaseErrorScreen error={boot.error} onRetry={retry} />;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.ground },
          headerStyle: { backgroundColor: colors.ground },
          headerTintColor: colors.ink,
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="accounts/index" options={{ headerShown: true, title: "Accounts" }} />
        <Stack.Screen name="accounts/[id]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="categories/index" options={{ headerShown: true, title: "Categories" }} />
        <Stack.Screen name="categories/[id]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="budgets" options={{ headerShown: true, title: "Budgets" }} />
        <Stack.Screen name="repeating/index" options={{ headerShown: true, title: "Repeating payments" }} />
        <Stack.Screen name="repeating/[id]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="backup" options={{ headerShown: true, title: "Backup & restore" }} />
        <Stack.Screen name="delete-data" options={{ headerShown: true, title: "Delete all data" }} />
        <Stack.Screen name="updates" options={{ headerShown: true, title: "Check for updates" }} />
        <Stack.Screen name="catch-up" options={{ headerShown: true, title: "Catch up" }} />
        <Stack.Screen name="unrecorded/[id]" options={{ headerShown: true, title: "Unrecorded" }} />
        <Stack.Screen
          name="add"
          // The sheet is drawn by the screen itself (components/Sheet): a native form sheet
          // steals scroll-up gestures to close itself.
          options={{ presentation: "transparentModal", animation: "none", contentStyle: { backgroundColor: "transparent" } }}
        />
        <Stack.Screen
          name="pay"
          options={{ presentation: "transparentModal", animation: "none", contentStyle: { backgroundColor: "transparent" } }}
        />
      </Stack>
      <AskHost />
      <SnackbarHost />
    </GestureHandlerRootView>
  );
}
