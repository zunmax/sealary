/** Finds which programs listen on a set of ports, so start.ts can tell its own earlier copies apart from other
software and stop only the former. */
import { execFile } from "node:child_process";
import { readFile, readlink } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { sep } from "node:path";
import { promisify } from "node:util";

const ON_WINDOWS = process.platform === "win32";
const run = promisify(execFile);

/** A program that listens on one of the ports. `origin` is its command line, or its folder where that is not Windows;
`pid` is 0 and both strings are empty when the port is in use but the holder cannot be named. */
export type PortHolder = { port: number; pid: number; program: string; origin: string };

async function windowsPortHolders(ports: number[]): Promise<PortHolder[]> {
  const query = `
    $found = Get-NetTCPConnection -State Listen | Where-Object { ${ports.join(",")} -contains $_.LocalPort } | Sort-Object LocalPort, OwningProcess -Unique | ForEach-Object {
      $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)"
      @{ port = $_.LocalPort; pid = $_.OwningProcess; program = [string]$process.Name; origin = [string]$process.CommandLine }
    }
    ConvertTo-Json -Compress -InputObject @($found)`;
  const { stdout } = await run("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    query,
  ]);
  return JSON.parse(stdout) as PortHolder[];
}

function isTaken(port: number): Promise<boolean> {
  return new Promise((resolvePromise) => {
    const probe = createServer();
    probe.once("error", (error: NodeJS.ErrnoException) =>
      resolvePromise(error.code === "EADDRINUSE" || error.code === "EACCES"),
    );
    probe.once("listening", () => probe.close(() => resolvePromise(false)));
    probe.listen(port, "127.0.0.1");
  });
}

/** Whether something answers on the IPv6 address of this computer, which a browser may try first for `localhost`. */
function answersOnIpv6(port: number): Promise<boolean> {
  return new Promise((resolvePromise) => {
    const socket = connect({ port, host: "::1", timeout: 1000 });
    const finish = (isAnswered: boolean) => {
      socket.destroy();
      resolvePromise(isAnswered);
    };
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.once("timeout", () => finish(false));
  });
}

/** Whether a program listens on the port, true even when lsof, ss and /proc are all missing or say nothing. */
const portInUse = async (port: number): Promise<boolean> =>
  (await isTaken(port)) || (await answersOnIpv6(port));

const lines = (command: string, args: string[]) =>
  run(command, args).then(
    ({ stdout }) => stdout.trim().split("\n").filter(Boolean),
    () => [] as string[],
  );

/** The pids listening on the port, from lsof, then ss, then /proc, because Debian, container and WSL images often ship
none of the first two. An empty result means the port is held by a program this process cannot name. */
async function listeningPids(port: number): Promise<number[]> {
  for (const find of [lsofPids, ssPids, procPids]) {
    const found = await find(port).catch(() => [] as string[]);
    if (found.length > 0) return [...new Set(found.map(Number))];
  }
  return [];
}

const lsofPids = (port: number) => lines("lsof", ["-nP", "-tiTCP:" + port, "-sTCP:LISTEN"]);

const ssPids = (port: number) =>
  lines("ss", ["-ltnpH", `sport = :${port}`]).then((rows) =>
    rows.flatMap((row) => [...row.matchAll(/pid=(\d+)/g)].map((match) => match[1])),
  );

/** Maps the listening socket's inode from /proc/net/tcp to the pid that holds it as an open file. */
async function procPids(port: number): Promise<string[]> {
  const inodes = new Set<string>();
  for (const file of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    const text = await readFile(file, "utf8").catch(() => "");
    for (const row of text.split("\n").slice(1)) {
      const fields = row.trim().split(/\s+/);
      if (
        fields[3] === "0A" &&
        fields[9] &&
        Number.parseInt(fields[1]?.split(":")[1] ?? "", 16) === port
      )
        inodes.add(fields[9]);
    }
  }
  if (inodes.size === 0) return [];
  const owners: string[] = [];
  for (const pid of (await lines("ls", ["/proc"])).filter((name) => /^\d+$/.test(name)))
    for (const fd of await lines("ls", [`/proc/${pid}/fd`]).catch(() => [])) {
      const target = await readlink(`/proc/${pid}/fd/${fd}`).catch(() => "");
      if (inodes.has(/socket:\[(\d+)\]/.exec(target)?.[1] ?? "")) owners.push(pid);
    }
  return owners;
}

/** The program name and working folder of a process, from lsof where it exists, otherwise from /proc on Linux. */
async function describeProcess(pid: number): Promise<{ program: string; origin: string }> {
  const fields = await lines("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fcn"]);
  const field = (letter: string) => fields.find((line) => line.startsWith(letter))?.slice(1) ?? "";
  if (field("c") || field("n")) return { program: field("c"), origin: field("n") };
  const program = await readFile(`/proc/${pid}/comm`, "utf8").then(
    (text) => text.trim(),
    () => "",
  );
  const origin = await readlink(`/proc/${pid}/cwd`).catch(() => "");
  return { program, origin };
}

async function unixPortHolders(ports: number[]): Promise<PortHolder[]> {
  const holders: PortHolder[] = [];
  for (const port of ports) {
    if (!(await portInUse(port))) continue;
    const pids = await listeningPids(port);
    if (pids.length === 0) holders.push({ port, pid: 0, program: "", origin: "" });
    for (const pid of pids) holders.push({ port, pid, ...(await describeProcess(pid)) });
  }
  return holders;
}

export const portHolders = (ports: number[]): Promise<PortHolder[]> =>
  (ON_WINDOWS ? windowsPortHolders : unixPortHolders)(ports);

/** Whether the holder is one of this project's own services, rather than something else that uses the port. `root` is
the repository folder, ending in a path separator. */
export function isOurs({ program, origin }: PortHolder, root: string): boolean {
  if (!origin) return false;
  if (!ON_WINDOWS) return origin.startsWith(root);
  return (
    /^node(\.exe)?$/i.test(program) &&
    origin.replaceAll("/", sep).toLowerCase().includes(root.toLowerCase())
  );
}
