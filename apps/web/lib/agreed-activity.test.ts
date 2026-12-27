import assert from "node:assert/strict";
import { test } from "node:test";
import type { ActivityLog } from "@sealary/sdk";
import { freshState } from "stellar-confidential-token-sdk";
import { agreedActivity } from "./agreed-activity";

const log = (spendable: bigint): ActivityLog => ({ spendable, receiving: 0n, entries: [] });

const balance = (spendable: bigint) => {
  const state = freshState("account");
  return { ...state, spendable: { ...state.spendable, v: spendable } };
};

test("a history that adds up to the balance is taken at once", async () => {
  let reads = 0;
  const agreed = await agreedActivity(
    log(1n),
    async () => {
      reads++;
      return log(5n);
    },
    async () => balance(5n),
  );
  assert.equal(agreed.log.spendable, 5n);
  assert.equal(reads, 1);
});

test("a saved history that no longer adds up is read again from its start", async () => {
  const agreed = await agreedActivity(
    log(9n),
    async (from) => log(from.spendable + 5n),
    async () => balance(5n),
  );
  assert.equal(agreed.log.spendable, 5n);
});

test("a history that never adds up is not shown", async () => {
  const altered = agreedActivity(
    log(0n),
    async () => log(50n),
    async () => balance(5n),
  );
  await assert.rejects(altered, /does not add up/);
});
