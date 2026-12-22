// Run: node scripts/check-version.mjs
import assert from "node:assert/strict";
import { isNewerVersion } from "../src/domain/version.ts";

assert.equal(isNewerVersion("1.3.0", "1.2.0"), true);
assert.equal(isNewerVersion("1.10.0", "1.9.2"), true);
assert.equal(isNewerVersion("2", "1.9.9"), true);
assert.equal(isNewerVersion("1.2.0", "1.2.0"), false);
assert.equal(isNewerVersion("1.2", "1.2.0"), false);
assert.equal(isNewerVersion("1.1.9", "1.2.0"), false);
assert.equal(isNewerVersion("v1.3.0", "1.2.0"), false);
assert.equal(isNewerVersion(13, "1.2.0"), false);
assert.equal(isNewerVersion(undefined, "1.2.0"), false);
assert.equal(isNewerVersion("1.3.0", "?"), false);
console.log("check-version: ok");
