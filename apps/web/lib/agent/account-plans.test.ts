import assert from "node:assert/strict";
import { test } from "node:test";
import { switchPostQuantum } from "./account-plans";
import type { AgentApp } from "./app";
import { USDC, testCompany } from "./test-company";

function appOf(side: AgentApp["side"], feeBalance: bigint): AgentApp {
  const app = testCompany();
  const session = { ...app.session, account: {}, isPostQuantum: false, feeBalance };
  return { ...app, side, session } as unknown as AgentApp;
}

test("an employee needs gas for what the relayer does not send, and a company is asked for it", async () => {
  await assert.rejects(switchPostQuantum(appOf("employee", 0n), { on: true }), /needs gas/);
  for (const app of [appOf("employee", 200n * USDC), appOf("employer", 0n)])
    assert.equal((await switchPostQuantum(app, { on: true })).approve, "Turn on");
});
