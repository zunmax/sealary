/** Checks the Node.js version, installs or updates the packages, then runs start, demo or verify. Plain JavaScript with
only node: modules, so it also runs on an older Node.js, far enough to report which version is needed. */
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

/** The first version number in `text`, as [major, minor, patch]. */
function parseVersion(text) {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text ?? "");
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [0, 0, 0];
}

function isOlder(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** Whether `version` fits `range`, which holds parts like `^22.22.1` or `>=24.0.0`, separated by `||`. */
function isSupported(version, range) {
  return range.split("||").some((part) => {
    const from = parseVersion(part);
    return !isOlder(version, from) && (!part.includes("^") || version[0] === from[0]);
  });
}

function checkNodeVersion() {
  if (!isSupported(parseVersion(process.versions.node), pkg.engines.node)) {
    console.error(
      `Sealary needs Node.js ${pkg.engines.node}, but this is Node.js ${process.versions.node}; install it from https://nodejs.org (or run "nvm install" to use the version in .nvmrc), then run the same command again.`,
    );
    process.exit(1);
  }
}

/** The installed pnpm when it has the major version that this repository pins. Otherwise npx fetches the pinned one. */
function pnpmCommand() {
  const pinned = parseVersion(pkg.packageManager);
  const { stdout } = spawnSync("pnpm --version", { cwd: ROOT, shell: true, encoding: "utf8" });
  return parseVersion(stdout)[0] === pinned[0] ? "pnpm" : `npx --yes pnpm@${pinned.join(".")}`;
}

/** Runs one shell command to its end and resolves with its exit code. */
function run(command, env) {
  return new Promise((done) => {
    const child = spawn(command, {
      cwd: ROOT,
      shell: true,
      stdio: "inherit",
      env: { ...process.env, ...env },
    });
    child.on("error", () => done(1));
    child.on("exit", (code, signal) => done(code ?? (signal ? 1 : 0)));
  });
}

/** Runs one shell command but keeps its output, so several checks can run at once and print a tidy list afterwards. */
function runQuietly(command, env) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(command, { cwd: ROOT, shell: true, env: { ...process.env, ...env } });
    let output = "";
    const collect = (chunk) => {
      output += chunk.toString();
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    const finish = (code) => done({ code, ms: Date.now() - started, output });
    child.on("error", (error) => {
      output += error.message;
      finish(1);
    });
    /** Unlike "exit", "close" comes after the last of the output. */
    child.on("close", (code) => finish(code ?? 1));
  });
}

/** Runs on every command, so it also covers a `git pull`; it takes about a second when nothing changed. CI and the purge
flag keep it from ever stopping at a question when there is no terminal or node_modules came from another pnpm version. */
async function install(pnpm) {
  const code = await run(`${pnpm} install --frozen-lockfile --config.confirmModulesPurge=false`, {
    CI: "1",
  });
  if (code !== 0) {
    console.error(
      "\nInstalling the packages failed (see pnpm's output above); check your internet connection and any proxy, then run the same command again.",
    );
    process.exit(code);
  }
}

function start() {
  /** tsx runs start.ts and resolves its TypeScript imports; it belongs to the scripts package, so this runs from there. */
  const child = spawn(process.execPath, ["--import", "tsx", "start.ts"], {
    cwd: join(ROOT, "scripts"),
    stdio: "inherit",
  });
  /** start.ts stops the services on Ctrl+C, so this process waits for it instead of exiting first. */
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {});
  child.on("error", (error) => {
    console.error(error.message);
    process.exit(1);
  });
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

function printResults(results) {
  const name = Math.max(...results.map((r) => r.name.length), 7);
  console.log(`\n${"Check".padEnd(name)}  Result    Time`);
  for (const { name: label, code, ms, skipped } of results) {
    const result = skipped ? "skipped" : code === 0 ? "passed" : "FAILED";
    const time = skipped ? "" : `${(ms / 1000).toFixed(1)}s`;
    console.log(`${label.padEnd(name)}  ${result.padEnd(9)} ${time}`);
  }
}

async function verify(pnpm) {
  /** These read the code and do not touch the network, so they run side by side. */
  const offline = [
    { name: "format", command: `${pnpm} format:check` },
    { name: "lint", command: `${pnpm} lint` },
    { name: "types", command: `${pnpm} check-types` },
    { name: "knip", command: `${pnpm} knip` },
    { name: "tests", command: `${pnpm} test` },
  ];
  console.log("Running the offline checks together...\n");
  const results = await Promise.all(
    offline.map(({ name, command }) =>
      runQuietly(command).then((result) => {
        console.log(
          `${result.code === 0 ? "ok  " : "FAIL"} ${name} (${(result.ms / 1000).toFixed(1)}s)`,
        );
        return { name, ...result };
      }),
    ),
  );

  const hasCargo = spawnSync("cargo --version", { shell: true, stdio: "ignore" }).status === 0;
  if (hasCargo) {
    console.log("\nRunning the contract tests...");
    results.push({ name: "contracts", ...(await runQuietly(`${pnpm} test:contracts`)) });
  } else {
    console.log(
      "\nSkipping the contract tests: Rust is not installed (install it from https://rustup.rs).",
    );
    results.push({ name: "contracts", skipped: true, code: 0, ms: 0, output: "" });
  }

  for (const { name, code, output, skipped } of results)
    if (!skipped && code !== 0) console.log(`\n----- ${name} output -----\n${output.trim()}`);

  printResults(results);
  const failed = results.some(({ code, skipped }) => !skipped && code !== 0);
  console.log(failed ? "\nSome checks failed." : "\nEverything passed.");
  process.exit(failed ? 1 : 0);
}

async function main() {
  checkNodeVersion();
  const [command, ...options] = process.argv.slice(2);
  if (!["start", "demo", "verify"].includes(command)) {
    console.error(`Unknown command "${command ?? ""}". Use start, demo or verify.`);
    process.exit(1);
  }
  const pnpm = pnpmCommand();
  await install(pnpm);
  if (command === "start") return start();
  if (command === "verify") return verify(pnpm);
  process.exit(await run([pnpm, "--filter scripts demo", ...options].join(" ")));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
