import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import { Grumpkin } from "stellar-confidential-token-sdk";

import { SalaryList, personLeaf, salaryLock } from "./salary-list";

/** `contracts/token` is tested against the same numbers. */
const PERSON = StrKey.encodeEd25519PublicKey(
  Uint8Array.from({ length: 32 }, (_, i) => (i < 16 ? 1 : 2)),
);
const ROOTS: [number, bigint][] = [
  [0, 0x108c53dd6d157fe3198b3739510f33c7ab71879cb92521a3fff0aa5cc321072an],
  [1, 0x125be25976cf32e3c6d76fe860b11f36f1648e9c97f680604f65584926a87318n],
  [2, 0x1cb80d15959bfc32c82f83a142939507271afbdd40931437a324937a6f5ac709n],
  [5, 0x0cf2f12b32e9089e41e9784291c11ddc50c0c5510c061078229f304b162e08d9n],
  [25, 0x2a17f613be426e49318edf5558c0be2c29c20be5b03749d1e69a7ce3a3ee67b5n],
];

const upTo = (count: number): bigint[] => Array.from({ length: count }, (_, i) => BigInt(i + 1));

test("the hashes are those of the contract", () => {
  assert.equal(
    personLeaf(PERSON, 9n),
    0x09ecc2e7af82e73f038c884a43fc587d82a7f3057a77a5e83a591d06965e282fn,
  );
  assert.equal(
    salaryLock(PERSON, 7n),
    0x035fed500fcf54f22d3fde5892c8efe03086e73efec5a68851ec729690f16476n,
  );
});

test("a list has the root that the contract computes", async () => {
  for (const [count, root] of ROOTS) assert.equal((await SalaryList.of(upTo(count))).root, root);
});

test("a leaf is found at its index, and one that is not there is not", async () => {
  const list = await SalaryList.of(upTo(5));
  const place = list.find(5n);
  assert.equal(place?.index, 4);
  assert.deepEqual(place, list.place(4));
  /** The last leaf has no neighbour yet, and the four before it are one part two levels up. */
  const four = await SalaryList.of(upTo(4));
  assert.equal(place?.path[0], 0n);
  assert.equal(place?.path[2], four.place(4).path[2]);
  assert.equal(list.find(6n), null);
  assert.ok(Grumpkin.Fp.isValid(list.root));
});
