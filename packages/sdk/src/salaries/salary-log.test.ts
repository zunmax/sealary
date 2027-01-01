import assert from "node:assert/strict";
import { test } from "node:test";
import { sha256 } from "@noble/hashes/sha2.js";
import { nativeToScVal, xdr } from "@stellar/stellar-sdk";

import { concatBytes, toHex } from "../crypto/encryption";
import type { History } from "../stellar/events";
import { LOG_START, readSalaryLog } from "./salary-log";

const TOKEN = "CAMIYQ3TTBJZTAYP3NVHLQ2CYOT4ZYIIAMZRTF4ZSM7TEF5JTERFA6CZ";
const FIRST_LEDGER = 1000;
const ledgerOf = (index: number) => FIRST_LEDGER + index;
const cursorAt = (ledger: number) => `${BigInt(ledger) << 32n}-0000000000`;
const sealedKey = (index: number) => new Uint8Array(8).fill(index + 1);

/** A token whose log holds one passed key per ledger. `counts` is how many there are at each request, in the order in which
the requests arrive, and the last one stays. A server that is not honest sends `extra` more. */
function tokenWith(counts: number[], extra = 0): History {
  const now = () => (counts.length > 1 ? counts.shift() : counts[0]) ?? 0;
  const simulate = async () => {
    const events = now();
    let digest: Uint8Array = new Uint8Array(32);
    for (let i = 0; i < events; i++)
      digest = sha256(concatBytes(digest, Uint8Array.of(4), sealedKey(i)));
    return nativeToScVal(
      { digest: Buffer.from(digest), events },
      { type: { events: ["symbol", "u32"] } },
    );
  };
  const getEvents = async ({
    cursor,
    startLedger = 0,
  }: {
    cursor?: string;
    startLedger?: number;
  }) => {
    const count = now() + extra;
    const from = cursor ? Number(BigInt(cursor.split("-")[0] ?? 0) >> 32n) + 1 : startLedger;
    const latestLedger = ledgerOf(count - 1);
    const events = Array.from({ length: count }, (_, i) => i)
      .filter((i) => ledgerOf(i) >= from)
      .map((i) => ({
        id: cursorAt(ledgerOf(i)),
        topic: [xdr.ScVal.scvSymbol("keys_passed")],
        value: nativeToScVal({ sealed: Buffer.from(sealedKey(i)) }),
        txHash: toHex(new Uint8Array(32).fill(i)),
        ledgerClosedAt: "2027-01-01T10:00:00Z",
      }));
    return { events, latestLedger, cursor: cursorAt(latestLedger) };
  };
  const client = {
    deployment: { token: TOKEN, fromLedger: FIRST_LEDGER },
    simulate,
    server: { getHealth: async () => ({ oldestLedger: 1 }), getEvents },
  };
  return { client } as unknown as History;
}

test("entries that are made while the log is read do not count as missing", async () => {
  for (const counts of [[3], [3, 4], [3, 4, 6], [3, 4, 6, 7, 9]]) {
    const { entries, position } = await readSalaryLog(tokenWith([...counts]), LOG_START);
    assert.equal(position.missing, 0, `after ${counts.join(", ")} entries`);
    assert.equal(entries.length, position.seen);
    assert.equal(new Set(entries.map(({ id }) => id)).size, entries.length);
  }
});

test("a server that leaves an entry out or adds one is noticed", async () => {
  const { position } = await readSalaryLog(tokenWith([5], -1), LOG_START);
  assert.equal(position.missing, 1);
  await assert.rejects(readSalaryLog(tokenWith([5], 1), LOG_START), /not the ones on Stellar/);
});
