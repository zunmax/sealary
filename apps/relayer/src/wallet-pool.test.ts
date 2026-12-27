import assert from "node:assert/strict";
import { test } from "node:test";
import type { Signer } from "stellar-confidential-token-sdk";

import { WalletPool } from "./wallet-pool";

const wallet = (publicKey: string): Signer => ({
  publicKey,
  sign: () => Promise.reject(new Error("This wallet signs nothing.")),
});

test("a site that uses every wallet waits behind the others", async () => {
  const [first, second] = [wallet("first"), wallet("second")];
  const pool = new WalletPool([first, second]);
  await pool.take(0, "busy");
  await pool.take(0, "busy");
  const got: string[] = [];
  const waiting = ["busy", "busy", "other"].map((site) =>
    pool.take(1_000, site).then(() => got.push(site)),
  );
  pool.giveBack(first);
  await waiting[2];
  assert.deepEqual(got, ["other"]);
  pool.giveBack(second);
  await waiting[0];
  pool.giveBack(first);
  await waiting[1];
  assert.deepEqual(got, ["other", "busy", "busy"]);
});

test("a wallet goes back to the pool when nobody waits any longer", async () => {
  const only = wallet("only");
  const pool = new WalletPool([only]);
  assert.equal(await pool.take(0, "one"), only);
  assert.equal(await pool.take(1, "two"), null);
  pool.giveBack(only);
  assert.equal(await pool.take(0, "three"), only);
});
