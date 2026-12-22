// Runs every scripts/check-*.mjs in its own process. Run: npm run check
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const dir = new URL(".", import.meta.url);
const checks = readdirSync(dir).filter((f) => /^check-.+\.mjs$/.test(f)).sort();
let failed = 0;
for (const file of checks) {
  const result = spawnSync(
    process.execPath,
    ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--import", "./scripts/register-ts.mjs", `scripts/${file}`],
    { stdio: "inherit" },
  );
  if (result.status !== 0) failed++;
}
if (failed) {
  console.error(`${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
