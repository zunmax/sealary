import assert from "node:assert/strict";
import { after, test } from "node:test";
import { CircuitProver, fromHex, toBytes32BE } from "stellar-confidential-token-sdk";

import { sampleClaim } from "../../scripts/sample-claim";
import { claimCircuit } from "../circuits";

const prover = new CircuitProver(claimCircuit, { zk: true });
after(() => prover.destroy());

test("a claim proves what the token checks, in its order", async () => {
  const { fields, inputs } = await sampleClaim(12_345_678_900n);
  const result = await prover.prove(inputs);
  assert.ok(await prover.verify(result));
  const [, people, salaries, spent, x, y] = result.publicInputs.map((input) =>
    toBytes32BE(fromHex(input)),
  );
  assert.deepEqual(people, fields.people_root);
  assert.deepEqual(salaries, fields.salaries_root);
  assert.deepEqual(spent, fields.spent);
  assert.deepEqual([...(x ?? []), ...(y ?? [])], [...(fields.received ?? [])]);
});

test("nobody proves a claim with another person's secret, amount or place", async () => {
  const { inputs } = await sampleClaim(1n);
  const wrong = {
    owner_secret: "0x01",
    salt: "0x01",
    origin: "0x01",
    spent: "0x01",
    token: "0x01",
  };
  for (const [name, value] of Object.entries(wrong))
    await assert.rejects(prover.prove({ ...inputs, [name]: value }), name);
  const other = Object.entries((await sampleClaim(2n)).inputs);
  const paid = Object.fromEntries(other.filter(([name]) => name.startsWith("paid_")));
  await assert.rejects(prover.prove({ ...inputs, ...paid }));
});
