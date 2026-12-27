import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { VERSION } from "./tools";

/** Every place that pins the published program names an exact version, so a newer one runs only after its owner changes
the settings. They must all match the version in package.json, or an upgrade leaves stale instructions behind. */
const PINNED_IN = {
  "README.md": "../README.md",
  "apps/web/lib/agent/setup-text.ts": "../../../apps/web/lib/agent/setup-text.ts",
} as const;

const PIN = /@sealary\/agent@(\d+\.\d+\.\d+)/g;

for (const [name, path] of Object.entries(PINNED_IN)) {
  test(`${name} pins @sealary/agent@${VERSION}`, () => {
    const text = readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
    const found = [...text.matchAll(PIN)].map((match) => match[1]);
    assert.ok(found.length > 0, `no @sealary/agent@<version> pin in ${name}`);
    for (const version of found) assert.equal(version, VERSION);
  });
}
