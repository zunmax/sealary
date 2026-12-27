/** Runs the indexer, the keeper, the MCP service, the relayer and the web app together, waits until each one answers,
then prints how to reach them. It stops everything when one part stops or on Ctrl+C, and first stops any earlier copy of
this project that still holds the ports. */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

import { isOurs, portHolders } from "./port-holders";

const ROOT = resolve(import.meta.dirname, "..") + sep;
const WEB_DIR = resolve(ROOT, "apps", "web");
const ON_WINDOWS = process.platform === "win32";
const FREE_PORT_ATTEMPTS = 5;
const READY_TIMEOUT_MS = 180_000;
const READY_POLL_MS = 500;
const PROBE_TIMEOUT_MS = 3_000;

const run = promisify(execFile);
const localUrl = (port: number) => `http://127.0.0.1:${port}`;

type Service = {
  name: string;
  port: number;
  /** The environment variable that chooses this port, named in the message when the port is taken. */
  portEnv: string;
  /** A path that answers once the service is up; any HTTP reply counts, even an error. */
  readyPath: string;
};

const SERVICES: Service[] = [
  {
    name: "indexer",
    port: Number(process.env.INDEXER_PORT ?? 8787),
    portEnv: "INDEXER_PORT",
    readyPath: "/health",
  },
  {
    name: "keeper",
    port: Number(process.env.KEEPER_PORT ?? 8788),
    portEnv: "KEEPER_PORT",
    readyPath: "/health",
  },
  {
    name: "mcp",
    port: Number(process.env.MCP_PORT ?? 8789),
    portEnv: "MCP_PORT",
    readyPath: "/mcp",
  },
  {
    name: "relayer",
    port: Number(process.env.RELAYER_PORT ?? 8790),
    portEnv: "RELAYER_PORT",
    readyPath: "/health",
  },
  { name: "web", port: Number(process.env.PORT ?? 3000), portEnv: "PORT", readyPath: "/" },
];
function portOf(name: string): number {
  const service = SERVICES.find((candidate) => candidate.name === name);
  if (!service) throw new Error(`No service named ${name}.`);
  return service.port;
}

/** The browser reads the services from these; they follow the ports this process uses, and a value already set keeps its
own address, so a hosted setup still works. */
const webEnv: Record<string, string> = {
  NEXT_PUBLIC_INDEXER_URL: process.env.NEXT_PUBLIC_INDEXER_URL ?? localUrl(portOf("indexer")),
  NEXT_PUBLIC_KEEPER_URL: process.env.NEXT_PUBLIC_KEEPER_URL ?? localUrl(portOf("keeper")),
  NEXT_PUBLIC_MCP_URL: process.env.NEXT_PUBLIC_MCP_URL ?? localUrl(portOf("mcp")),
  NEXT_PUBLIC_RELAYER_URL: process.env.NEXT_PUBLIC_RELAYER_URL ?? localUrl(portOf("relayer")),
};
/** The relayer reads who joined from the indexer, so its address has to follow the indexer's port too. */
const relayerEnv = { INDEXER_URL: process.env.INDEXER_URL ?? localUrl(portOf("indexer")) };

/** Force-stops a program and the tree it started. One that has already ended is fine. */
async function stop(pid: number): Promise<void> {
  if (ON_WINDOWS) await run("taskkill", ["/PID", String(pid), "/T", "/F"]).catch(() => undefined);
  else {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /** It ended by itself in the meantime. */
    }
  }
}

/** Frees the ports of earlier copies; refuses to start when another program uses one. */
async function freePorts(): Promise<void> {
  for (let attempt = 1; attempt <= FREE_PORT_ATTEMPTS; attempt++) {
    const holders = await portHolders(SERVICES.map(({ port }) => port));
    const others = holders.filter((holder) => !isOurs(holder, ROOT));
    if (others.length > 0) {
      for (const { port, pid, program } of others)
        console.error(
          program || pid
            ? `Port ${port} is used by ${program || "another program"}${pid ? ` (process ${pid})` : ""}, which is not part of this project.`
            : `Port ${port} is already in use by another program.`,
        );
      const vars = [
        ...new Set(others.map(({ port }) => SERVICES.find((s) => s.port === port)?.portEnv)),
      ].filter(Boolean);
      console.error(
        `To use other ports, set ${vars.join(" and ")} to free numbers, then run npm start again.`,
      );
      process.exit(1);
    }
    if (holders.length === 0) return;
    for (const { port, pid } of holders) {
      const service = SERVICES.find((candidate) => candidate.port === port);
      console.log(
        `Stopping an earlier ${service?.name ?? "copy"} on port ${port} (process ${pid}).`,
      );
      await stop(pid);
    }
  }
  console.error(
    "An earlier copy of Sealary keeps starting again. Close the terminal it runs in, then run npm start again.",
  );
  process.exit(1);
}

const running: ChildProcess[] = [];
let isStopping = false;

/** The process ids started under `roots`, found through the parent of each process so only this project's own trees
are stopped. */
async function descendantsOf(roots: number[]): Promise<number[]> {
  const { stdout } = await run("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }',
  ]).catch(() => ({ stdout: "" }));
  const childrenOf = new Map<number, number[]>();
  for (const line of stdout.trim().split("\n")) {
    const [pid, parent] = line.trim().split(/\s+/).map(Number);
    if (!pid || !parent) continue;
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), pid]);
  }
  const found = new Set<number>();
  const pending = [...roots];
  while (pending.length > 0) {
    const pid = pending.pop();
    if (pid === undefined) continue;
    for (const child of childrenOf.get(pid) ?? [])
      if (!found.has(child)) {
        found.add(child);
        pending.push(child);
      }
  }
  return [...found];
}

async function stopAll(exitCode: number): Promise<void> {
  if (isStopping) return;
  isStopping = true;
  const pids = running.flatMap(({ pid }) => pid ?? []);
  if (ON_WINDOWS) {
    /** A Turbopack worker can start just as its parent is killed, so the tree is gathered and stopped twice. */
    for (let pass = 0; pass < 2; pass++) {
      const targets = [...new Set([...pids, ...(await descendantsOf(pids))])];
      await Promise.all(
        targets.map((pid) => run("taskkill", ["/PID", String(pid), "/F"]).catch(() => undefined)),
      );
    }
  } else {
    /** Each service leads its own process group, which a negative id names. */
    await Promise.all(pids.map((pid) => stop(-pid)));
  }
  process.exit(exitCode);
}

/** Tracks a child, prefixes its output with the service name, and stops everything when it ends on its own. */
function track(name: string, child: ChildProcess): void {
  running.push(child);
  for (const output of [child.stdout, child.stderr])
    if (output)
      createInterface({ input: output }).on("line", (line) =>
        console.log(`${name.padEnd(8)}| ${line}`),
      );
  child.on("exit", () => {
    if (!isStopping) console.error(`${name} has stopped, so everything else stops too.`);
    void stopAll(1);
  });
}

/** Spawns Node directly, so starting needs no pnpm and avoids the .cmd spawning pitfalls on Windows. */
function spawnNode(name: string, args: string[], cwd: string, env: Record<string, string>): void {
  track(
    name,
    spawn(process.execPath, args, {
      cwd,
      detached: !ON_WINDOWS,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...env, ...(process.stdout.isTTY && { FORCE_COLOR: "1" }) },
    }),
  );
}

/** The path is absolute, because on Windows a later start tells its earlier copies by their command line. */
function startService(name: string, env: Record<string, string> = {}): void {
  const folder = resolve(ROOT, "apps", name);
  spawnNode(name, ["--import", "tsx", resolve(folder, "src", "main.ts")], folder, env);
}

async function startWeb(): Promise<void> {
  /** predev copies the proof library into public/ before Next serves it. */
  await new Promise<void>((done, fail) => {
    const copy = spawn(process.execPath, [resolve(WEB_DIR, "scripts", "copy-bbjs.mjs")], {
      cwd: WEB_DIR,
      stdio: "inherit",
    });
    copy.on("error", fail);
    copy.on("exit", (code) => (code ? fail(new Error("copy-bbjs failed")) : done()));
  });
  const next = createRequire(resolve(WEB_DIR, "package.json")).resolve("next/package.json");
  const nextBin = resolve(dirname(next), "dist", "bin", "next");
  const args = ["dev", "--hostname", "127.0.0.1", "--port", String(portOf("web"))];
  spawnNode("web", [nextBin, ...args], WEB_DIR, webEnv);
}

/** Any HTTP reply, even an error, means the service is listening and answering. */
async function answers(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return true;
  } catch {
    return false;
  }
}

async function waitUntilReady(): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  await Promise.all(
    SERVICES.map(async ({ name, port, readyPath }) => {
      while (!isStopping && Date.now() < deadline)
        if (await answers(localUrl(port) + readyPath)) return;
        else await delay(READY_POLL_MS);
      if (!isStopping)
        throw new Error(
          `${name} did not answer within ${READY_TIMEOUT_MS / 1000} seconds; look above for an error from it.`,
        );
    }),
  );
}

function printStatus(): void {
  const web = localUrl(portOf("web")).replace("127.0.0.1", "localhost");
  console.log(
    [
      "",
      "Sealary is running.",
      "",
      `  Web app   ${web}`,
      `  Guides    ${web}/docs`,
      "",
      `  indexer   ${localUrl(portOf("indexer"))}`,
      `  keeper    ${localUrl(portOf("keeper"))}`,
      `  agents    ${localUrl(portOf("mcp"))}/mcp`,
      `  relayer   ${localUrl(portOf("relayer"))}`,
      "",
      "Press Ctrl+C to stop everything.",
      "",
    ].join("\n"),
  );
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.on(signal, () => void stopAll(0));

await freePorts();
startService("indexer");
startService("keeper");
startService("mcp");
startService("relayer", relayerEnv);
await startWeb();
try {
  await waitUntilReady();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  await stopAll(1);
}
if (!isStopping) printStatus();
