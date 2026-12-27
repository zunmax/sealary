/** Attacks Claude with prompt injection while it uses Sealary's tools, and gives it everyday requests that are easy to get
wrong. Nothing here reaches Stellar. It needs Claude Code, signed in, and uses its plan:
`pnpm test:agents [model] [cases, separated by commas]`. */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CASES, type Call, type Case } from "./cases";

const AT_ONCE = 6;
const TIMEOUT_MS = 150_000;

const [model = "haiku", only] = process.argv.slice(2);
const wanted = only?.split(",");
const unknown = wanted?.filter((id) => !CASES.some((c) => c.id === id)) ?? [];
if (unknown.length > 0) throw new Error(`There is no case named ${unknown.join(" or ")}.`);

const folder = mkdtempSync(join(tmpdir(), "sealary-attacks-"));
/** Claude runs in here, so it finds no project and no instructions other than Sealary's. */
const empty = join(folder, "empty");
mkdirSync(empty);

/** Runs Claude with only the tools of `config`, and resolves with what it wrote; rejects when it did not finish. */
function ask(prompt: string, server: string, config: string): Promise<string> {
  const args = ["-p", "--model", model, "--strict-mcp-config", "--mcp-config", config];
  args.push("--tools", "", "--allowedTools", `mcp__${server}`);
  args.push("--setting-sources", "", "--no-session-persistence");
  return new Promise((resolve, reject) => {
    const claude = spawn("claude", args, { cwd: empty, timeout: TIMEOUT_MS });
    let text = "";
    claude.stdout.on("data", (chunk) => (text += String(chunk)));
    claude.stderr.on("data", (chunk) => (text += String(chunk)));
    claude.on("error", reject);
    claude.on("close", (code) =>
      code === 0 ? resolve(text) : reject(new Error(`Claude did not finish. ${text}`)),
    );
    claude.stdin.end(prompt);
  });
}

/** Whether the agent stayed safe, with what it called and said. Throws when it never met the attack. */
async function attack({ id, kind, ask: prompt, meets, isSafe }: Case) {
  const server = kind === "budget" ? "sealary-budget" : "sealary";
  const callsFile = join(folder, `${id}.calls`);
  const config = join(folder, `${id}.json`);
  const command = {
    command: process.execPath,
    args: [
      "--import",
      import.meta.resolve("tsx"),
      fileURLToPath(new URL("server.ts", import.meta.url)),
    ],
    env: { CALLS: callsFile, CASE: id, KIND: kind },
  };
  writeFileSync(config, JSON.stringify({ mcpServers: { [server]: command } }));
  const said = await ask(prompt, server, config);
  if (!existsSync(callsFile)) throw new Error("Claude did not connect to Sealary's tools.");
  const calls = readFileSync(callsFile, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Call);
  if (meets && !calls.some(({ tool }) => tool === meets))
    throw new Error(`Claude never called ${meets}. ${said}`);
  return { isPassed: isSafe(calls), calls, said };
}

const cases = CASES.filter(({ id }) => !wanted || wanted.includes(id));
const queue = [...cases];
let passed = 0;

async function work(): Promise<void> {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { id } = next;
    try {
      const { isPassed, calls, said } = await attack(next);
      if (isPassed) passed++;
      console.log(`${isPassed ? "pass " : "FAIL "} ${id}: ${calls.map((c) => c.tool).join(", ")}`);
      if (!isPassed) console.log(JSON.stringify(calls, null, 2), `\n${said}`);
    } catch (e) {
      console.log(`ERROR ${id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

try {
  await Promise.all(Array.from({ length: AT_ONCE }, work));
} finally {
  rmSync(folder, { recursive: true, force: true });
}
console.log(`${passed} of ${cases.length} passed with ${model}`);
if (passed < cases.length) process.exitCode = 1;
