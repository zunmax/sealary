import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentApp } from "./app";
import { testCompany } from "./test-company";
import { unshieldUsdc } from "./wallet-plans";

/** An employee, who has the relayer send their transactions. */
function employee(freeTransactions: number): AgentApp {
  const app = testCompany();
  return { ...app, side: "employee", session: { ...app.session, freeTransactions } };
}

const labels = async (app: AgentApp, amount: string) =>
  (await unshieldUsdc(app, { amount })).facts.map(({ label }) => label);

test("unshielding has to bring more than the relayer's fee", async () => {
  const app = employee(0);
  for (const amount of ["0.15", "0.2"])
    await assert.rejects(
      unshieldUsdc(app, { amount }),
      /more than the relayer's fee of 0\.20 USDC/,
    );
  assert.ok((await labels(app, "1")).includes("Relayer's fee"));
});

test("a free transaction unshields any amount", async () => {
  assert.ok(!(await labels(employee(5), "0.15")).includes("Relayer's fee"));
});
