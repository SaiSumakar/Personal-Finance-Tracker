/** "1.10.0" is newer than "1.9.2". Anything that isn't dotted numbers is never newer, so a bad config prompts nobody. */
export function isNewerVersion(latest: unknown, installed: string): boolean {
  const parts = (v: unknown) => (typeof v === "string" && /^\d+(\.\d+)*$/.test(v) ? v.split(".").map(Number) : null);
  const a = parts(latest);
  const b = parts(installed);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}
