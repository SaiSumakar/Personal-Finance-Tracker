import { useEffect, useRef, useState, type ReactNode } from "react";
import * as ScreenCapture from "expo-screen-capture";
import { AppState, Platform, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { spacing, type, useColors } from "@/theme";

import { authenticate, canUseAppLock } from "./app-lock";

/** Away longer than this and Trace asks again. */
const RELOCK_AFTER_MS = 60_000;

/**
 * When app lock is on, covers the app on launch and after a minute in the background until the
 * person passes the device's biometrics or PIN. The app stays mounted underneath, so navigation
 * state survives; the cover is opaque.
 */
export function AppLockGate({ children }: { children: ReactNode }) {
  const enabled = useSettingsStore((s) => s.settings.appLock);
  const update = useSettingsStore((s) => s.update);
  const [locked, setLocked] = useState(enabled);
  const backgroundAt = useRef<number | null>(null);
  const authenticating = useRef(false);

  // With the lock on, the app switcher shows no balances: Android hides the window (this also
  // blocks screenshots, as banking apps do); iOS blurs its snapshot.
  useEffect(() => {
    const key = "app-lock";
    const apply = enabled
      ? Promise.all([
          ScreenCapture.preventScreenCaptureAsync(key),
          Platform.OS === "ios" ? ScreenCapture.enableAppSwitcherProtectionAsync() : null,
        ])
      : Promise.all([
          ScreenCapture.allowScreenCaptureAsync(key),
          Platform.OS === "ios" ? ScreenCapture.disableAppSwitcherProtectionAsync() : null,
        ]);
    apply.catch(() => {});
  }, [enabled]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      // The system PIN screen itself sends the app to the background; ignore that.
      if (authenticating.current) return;
      if (state === "background") backgroundAt.current = Date.now();
      if (state === "active" && backgroundAt.current !== null) {
        if (enabled && Date.now() - backgroundAt.current > RELOCK_AFTER_MS) setLocked(true);
        backgroundAt.current = null;
      }
    });
    return () => subscription.remove();
  }, [enabled]);

  const unlock = async () => {
    if (authenticating.current) return;
    authenticating.current = true;
    try {
      // The phone's screen lock was removed: there is nothing to ask for, so never trap the person.
      if (!(await canUseAppLock())) {
        setLocked(false);
        await update({ appLock: false });
        return;
      }
      if (await authenticate("Unlock Trace")) setLocked(false);
    } finally {
      authenticating.current = false;
    }
  };

  return (
    <>
      {children}
      {enabled && locked && <LockScreen onUnlock={unlock} />}
    </>
  );
}

function LockScreen({ onUnlock }: { onUnlock: () => Promise<void> }) {
  const colors = useColors();
  // Ask right away; the button is there if the prompt was dismissed.
  useEffect(() => {
    void onUnlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: colors.header }]} accessibilityViewIsModal>
      <Icon name="lock" color={colors.onHeader} size={40} />
      <Text accessibilityRole="header" style={[type.title, { color: colors.onHeader }]}>
        Trace is locked
      </Text>
      <Text style={[type.body, styles.body, { color: colors.onHeader }]}>Use your fingerprint, face or phone PIN to open it.</Text>
      <View style={styles.button}>
        <Button label="Unlock" onPress={() => void onUnlock()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.xl, zIndex: 1000 },
  body: { textAlign: "center", opacity: 0.9 },
  button: { alignSelf: "stretch", marginTop: spacing.lg },
});
