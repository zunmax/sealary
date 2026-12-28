import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { connectionOf, newConnectionSecret } from "@sealary/sdk/agents";

import { budgetCalls } from "./budget-calls";
import { VERSION } from "./tools";

const newAgentKey = (isPrivate: boolean): string =>
  connectionOf(newConnectionSecret(isPrivate)).agentKey;

const PROGRAM = fileURLToPath(new URL("main.ts", import.meta.url));

/** Starts the program as an agent does, with nothing from this computer's settings but `env`, and closes its input. */
async function run(env: Record<string, string>, ...args: string[]) {
  const program = spawn(
    process.execPath,
    ["--import", import.meta.resolve("tsx"), PROGRAM, ...args],
    { env, timeout: 60_000 },
  );
  let out = "";
  let problem = "";
  program.stdout.on("data", (chunk) => (out += String(chunk)));
  program.stderr.on("data", (chunk) => (problem += String(chunk)));
  program.stdin.end();
  const [code] = (await once(program, "close")) as [number | null];
  return { code, out, problem };
}

test("it tells its version", async () => {
  const { code, out } = await run({}, "--version");
  assert.equal(code, 0);
  assert.equal(out.trim(), `@sealary/agent ${VERSION}`);
});

test("it shows usage on standard output and exits cleanly", async () => {
  for (const flag of ["--help", "-h"]) {
    const { code, out, problem } = await run({}, flag);
    assert.equal(code, 0, flag);
    assert.match(out, /SEALARY_BUDGET/, flag);
    assert.match(out, /SEALARY_URL and SEALARY_KEY/, flag);
    assert.equal(problem, "", flag);
  }
});

test("another option stops it, and is not repeated because it could be a key", async () => {
  const { code, out, problem } = await run({}, "budget_secret");
  assert.equal(code, 1);
  assert.match(problem, /The only options are/);
  assert.doesNotMatch(problem, /budget_secret/);
  assert.equal(out, "", "standard output is only for messages to the agent");
});

test("with wrong settings it stops and says what is wrong", async () => {
  const key = newAgentKey(true);
  const cases: [Record<string, string>, RegExp][] = [
    [{}, /SEALARY_BUDGET, or SEALARY_URL and SEALARY_KEY, have to be set/],
    [{ SEALARY_KEY: key }, /SEALARY_URL is not an address/],
    [{ SEALARY_URL: "http://sealary.example", SEALARY_KEY: key }, /has to start with https/],
    [{ SEALARY_URL: "http://localhost:8789" }, /SEALARY_KEY is not a private/],
    [
      { SEALARY_URL: "http://localhost:8789", SEALARY_KEY: newAgentKey(false) },
      /SEALARY_KEY is not a private/,
    ],
    [{ SEALARY_BUDGET: "not a key" }, /SEALARY_BUDGET is not an agent key/],
  ];
  await Promise.all(
    cases.map(async ([env, expected]) => {
      const { code, out, problem } = await run(env);
      assert.equal(code, 1);
      assert.match(problem, expected);
      assert.equal(out, "", "standard output is only for messages to the agent");
    }),
  );
});

test("with a budget, an unknown action points to a tool that a budget has", async () => {
  const calls = budgetCalls(`budget_${Buffer.alloc(64, 5).toString("base64url")}`);
  assert.ok(calls);
  await assert.rejects(calls.settle("unknown", 0), /Call list_budget_payments/);
});

test("it ends when the agent closes its input", async () => {
  const { code, problem } = await run({
    SEALARY_URL: "http://localhost:8789",
    SEALARY_KEY: newAgentKey(true),
  });
  assert.equal(code, 0);
  assert.equal(problem, "");
});
