// Android app-icon shortcut: long-press Trace → "Add expense" opens trace's quick-add sheet
// through the app's own deep link (financetracker://add). Static shortcuts need no library:
// a res/xml file plus one meta-data entry on the main activity.
const fs = require("fs");
const path = require("path");
const { AndroidConfig, withAndroidManifest, withDangerousMod, withStringsXml } = require("expo/config-plugins");

const SHORTCUTS_XML = (scheme, packageName) => `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
  <shortcut
    android:shortcutId="add_expense"
    android:enabled="true"
    android:icon="@mipmap/ic_launcher"
    android:shortcutShortLabel="@string/shortcut_add_short"
    android:shortcutLongLabel="@string/shortcut_add_long">
    <intent
      android:action="android.intent.action.VIEW"
      android:targetPackage="${packageName}"
      android:targetClass="${packageName}.MainActivity"
      android:data="${scheme}://add" />
  </shortcut>
</shortcuts>
`;

module.exports = function withAddShortcut(config) {
  const scheme = Array.isArray(config.scheme) ? config.scheme[0] : config.scheme;
  const packageName = config.android?.package;
  if (!scheme || !packageName) throw new Error("with-add-shortcut needs expo.scheme and expo.android.package");

  config = withDangerousMod(config, [
    "android",
    async (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, "app/src/main/res/xml");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "shortcuts.xml"), SHORTCUTS_XML(scheme, packageName));
      return cfg;
    },
  ]);

  config = withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      [
        { $: { name: "shortcut_add_short" }, _: "Add expense" },
        { $: { name: "shortcut_add_long" }, _: "Add an expense" },
      ],
      cfg.modResults,
    );
    return cfg;
  });

  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity["meta-data"] = (activity["meta-data"] ?? []).filter((m) => m.$["android:name"] !== "android.app.shortcuts");
    activity["meta-data"].push({ $: { "android:name": "android.app.shortcuts", "android:resource": "@xml/shortcuts" } });
    return cfg;
  });
};
