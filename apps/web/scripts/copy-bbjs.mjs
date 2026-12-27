/** Copies bb.js's browser build to public/bbjs. bb.js starts its proving worker from a path relative to its own file, which
breaks once a bundler moves it, so the app loads this copy as native ESM at runtime instead. */
import { cpSync, rmSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(import.meta.resolve("@aztec/bb.js"));
const root = entry.slice(0, entry.lastIndexOf(`${sep}dest${sep}`));
const out = fileURLToPath(new URL("../public/bbjs", import.meta.url));
rmSync(out, { recursive: true, force: true });
cpSync(join(root, "dest", "browser"), out, { recursive: true });
