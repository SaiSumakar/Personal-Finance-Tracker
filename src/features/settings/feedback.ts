import { Alert, Linking } from "react-native";

import { installedVersion } from "./app-update";
import { readAppConfig } from "./app-config";

/** Used when the online config cannot be read or holds a bad value. */
const FALLBACK_EMAIL = "dev.apps.support@gmail.com";

// Anything else could add its own `?subject=` or `&cc=` to the mailto link.
const isEmail = (value: unknown): value is string => typeof value === "string" && /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(value);

/** Opens the user's email app with only the subject filled in: nothing about their money goes with it. */
export async function sendFeedback() {
  const config = await readAppConfig();
  const email = isEmail(config?.feedbackEmail) ? config.feedbackEmail : FALLBACK_EMAIL;
  const subject = encodeURIComponent(`Feedback about Trace (${installedVersion()})`);
  try {
    await Linking.openURL(`mailto:${email}?subject=${subject}`);
  } catch {
    Alert.alert("No email app found", `You can write to ${email} from any email app.`);
  }
}
