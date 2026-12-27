import assert from "node:assert/strict";
import { test } from "node:test";
import { rpc } from "@stellar/stellar-sdk";

import { stampTimes, type History } from "./events";

const NOW = Math.floor(Date.now() / 1000);

test("a time at which no ledger can have closed is not shown", async (t) => {
  const closedAt = { 1: NOW - 60, 2: 5, 3: NOW + 9_000_000, 4: NOW - 0.5 };
  t.mock.method(globalThis, "fetch", async () => Response.json({ closedAt, next: null }));
  const getTransaction = async (hash: string) => ({
    status: rpc.Api.GetTransactionStatus.SUCCESS,
    createdAt: hash === "three" ? String(NOW - 30) : "not a time",
  });
  const client = { cfg: { contracts: { token: "C" } }, server: { getTransaction } };
  const history = { client, indexerUrl: "http://localhost" } as unknown as History;
  const entries = ["one", "two", "three", "four"].map((txHash, index) => ({
    txHash,
    ledger: index + 1,
    at: null,
  }));
  await stampTimes(history, entries);
  assert.deepEqual(
    entries.map(({ at }) => at),
    [NOW - 60, null, NOW - 30, null],
  );
});
