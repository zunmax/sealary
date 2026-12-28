import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { reasonOf } from "service-kit/reason";

import { burnsInTurn, retryAt, retryPause } from "./courier";

test("a burn that never works does not keep the others in its transaction waiting", () => {
  const burns = Array.from({ length: 20 }, (_, i) => i);
  assert.deepEqual(burnsInTurn(burns, 0), [0, 1, 2]);
  const tried = Array.from({ length: 7 }, (_, failures) => burnsInTurn(burns, failures)).flat();
  assert.equal(new Set(tried).size, burns.length);
  assert.deepEqual(burnsInTurn([5], 9), [5]);
  assert.deepEqual(burnsInTurn([], 1), []);
});

test("a transfer that keeps failing is tried only a few times in its day", () => {
  let [seconds, tries] = [0, 0];
  while (seconds < 86_400) {
    tries += 1;
    seconds += retryPause({ failures: tries });
  }
  assert.equal(tries, 9);
  assert.equal(retryPause({ failures: 0 }), 300);
});

test("the last try of a transfer comes at the end of its day, and none after it", () => {
  const addedAt = 1_800_000_000;
  let [now, failures] = [addedAt, 0];
  while (now < addedAt + 86_400) {
    failures += 1;
    now = retryAt({ addedAt, failures }, now);
  }
  assert.equal(now, addedAt + 86_400);
  assert.equal(failures, 9);
});

test("a line in the log names no transaction and no account", () => {
  const hash = "0123456789abcdef".repeat(4);
  const account = Keypair.random().publicKey();
  const reason = reasonOf(new Error(`${account} failed in 0x${hash} (tx ${hash}).`));
  assert.equal(reason, "... failed in ... (tx ...).");
});
