import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";

import { SnackbarHost } from "@/components/Snackbar";
import { DatabaseErrorScreen } from "@/features/startup/DatabaseErrorScreen";
import { initializeContainer } from "@/di/container";
import { AppLockGate } from "@/features/lock/AppLockGate";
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
      .then(() => setBoot({ state: "ready" }))
      .catch((error: unknown) => setBoot({ state: "error", error }));
  }, []);

  useEffect(start, [start]);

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
    <AppLockGate>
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
        <Stack.Screen name="backup" options={{ headerShown: true, title: "Backup & restore" }} />
        <Stack.Screen
          name="add"
          options={{
            presentation: "formSheet",
            sheetAllowedDetents: [0.92],
            sheetGrabberVisible: true,
            contentStyle: { backgroundColor: colors.surface },
          }}
        />
      </Stack>
      <SnackbarHost />
    </AppLockGate>
  );
}
