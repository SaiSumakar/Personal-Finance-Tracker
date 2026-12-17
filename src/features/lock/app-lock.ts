import * as LocalAuthentication from "expo-local-authentication";

/** The phone has a screen lock (PIN, pattern, password or biometrics) Trace can ask for. */
export async function canUseAppLock(): Promise<boolean> {
  return (await LocalAuthentication.getEnrolledLevelAsync()) > LocalAuthentication.SecurityLevel.NONE;
}

/** Asks for biometrics, falling back to the device PIN. True when the person passed. */
export async function authenticate(promptMessage: string): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({ promptMessage, disableDeviceFallback: false, cancelLabel: "Cancel" });
  return result.success;
}
