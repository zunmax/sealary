import assert from "node:assert/strict";
import { test } from "node:test";
import { Refused } from "service-kit/refused";

import { NotSeenYet, againWhileBehind } from "./late-node";

/** Runs a check that fails with each of `errors` in turn and then passes. Returns what came of it, and after how many tries. */
async function check(errors: Error[]) {
  let tries = 0;
  const result = await againWhileBehind(() => {
    const error = errors[tries++];
    return error ? Promise.reject(error) : Promise.resolve("passed");
  }, 0).catch((e: unknown) => e);
  return { result, tries };
}

const notSeen = new NotSeenYet(404, "There is no run with this number.");

test("a check that fails because a node is behind is repeated", async () => {
  assert.deepEqual(await check([notSeen, notSeen]), { result: "passed", tries: 3 });
  assert.deepEqual(await check([new Error("The network is down.")]), {
    result: "passed",
    tries: 2,
  });
});

test("a check gives up after three tries, and at once for a reason that stays", async () => {
  assert.deepEqual(await check([notSeen, notSeen, notSeen]), { result: notSeen, tries: 3 });
  const refusal = new Refused(400, "This is not a Sealary payroll.");
  assert.deepEqual(await check([refusal]), { result: refusal, tries: 1 });
});
