import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import { Platform, useWindowDimensions } from "react-native";

// One name per meaning: SF Symbols on iOS, Material Symbols on Android.
const ICONS = {
  home: { ios: "house", android: "home" },
  activity: { ios: "list.bullet.rectangle", android: "receipt_long" },
  insights: { ios: "chart.pie", android: "insights" },
  settings: { ios: "gearshape", android: "settings" },
  add: { ios: "plus", android: "add" },
  show: { ios: "eye", android: "visibility" },
  hide: { ios: "eye.slash", android: "visibility_off" },
  lock: { ios: "lock.fill", android: "lock" },
  close: { ios: "xmark", android: "close" },
  retry: { ios: "arrow.clockwise", android: "refresh" },
  share: { ios: "square.and.arrow.up", android: "ios_share" },
  download: { ios: "arrow.down.doc", android: "download" },
  error: { ios: "exclamationmark.triangle", android: "error" },
  chevron: { ios: "chevron.right", android: "chevron_right" },
  expand: { ios: "chevron.down", android: "keyboard_arrow_down" },
  delete: { ios: "trash", android: "delete" },
  archive: { ios: "archivebox", android: "archive" },
  unarchive: { ios: "tray.and.arrow.up", android: "unarchive" },
  backspace: { ios: "delete.left", android: "backspace" },
  calendar: { ios: "calendar", android: "calendar_today" },
  merge: { ios: "arrow.triangle.merge", android: "merge" },
  check: { ios: "checkmark", android: "check" },
  transfer: { ios: "arrow.left.arrow.right", android: "swap_horiz" },
  wallet: { ios: "wallet.pass", android: "account_balance_wallet" },
  category: { ios: "tag", android: "label" },
  budget: { ios: "target", android: "target" },
  theme: { ios: "circle.lefthalf.filled", android: "contrast" },
  phone: { ios: "iphone", android: "smartphone" },
  light: { ios: "sun.max", android: "light_mode" },
  dark: { ios: "moon", android: "dark_mode" },
  quick: { ios: "bolt", android: "bolt" },
  repeat: { ios: "repeat", android: "event_repeat" },
  pause: { ios: "pause", android: "pause" },
  resume: { ios: "play", android: "play_arrow" },
  edit: { ios: "pencil", android: "edit" },
  remove: { ios: "minus", android: "remove" },
  backup: { ios: "clock.arrow.circlepath", android: "settings_backup_restore" },
  update: { ios: "arrow.down.circle", android: "system_update" },
  feedback: { ios: "envelope", android: "mail" },
  note: { ios: "square.and.pencil", android: "edit_note" },
  search: { ios: "magnifyingglass", android: "search" },
  filter: { ios: "line.3.horizontal.decrease", android: "filter_list" },
  warning: { ios: "exclamationmark.circle", android: "info" },
  down: { ios: "arrow.down.right", android: "trending_down" },
  up: { ios: "arrow.up.right", android: "trending_up" },
} satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol }>;

export type IconName = keyof typeof ICONS;

type Props = { name: IconName; size?: number; color: string };

/** Decorative by default: give the surrounding control the accessibility label. */
export function Icon({ name, size = 24, color }: Props) {
  const { fontScale } = useWindowDimensions();
  // Android draws the symbol as text, which grows with the system font size while its box doesn't, and gets clipped.
  const glyph = Platform.OS === "android" ? size / fontScale : size;
  return <SymbolView name={ICONS[name]} size={glyph} tintColor={color} style={{ width: size, height: size }} />;
}
