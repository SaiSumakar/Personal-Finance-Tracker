// Lets the check scripts import app TypeScript with Node's built-in type stripping:
// resolves "@/x" to src/x.ts and extensionless relative imports to .ts / index.ts.
// Run: node --import ./scripts/register-ts.mjs scripts/check-*.mjs
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const src = new URL("../src/", import.meta.url);

function asTs(url) {
  for (const candidate of [`${url}.ts`, `${url}/index.ts`]) {
    if (existsSync(fileURLToPath(candidate))) return candidate;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/")) {
      const url = asTs(new URL(specifier.slice(2), src).href);
      if (url) return { url, shortCircuit: true };
    }
    if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts") && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      const url = asTs(new URL(specifier, context.parentURL).href);
      if (url) return { url, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
