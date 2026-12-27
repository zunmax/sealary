import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import {
  H,
  auditorPublicKey,
  randomScalar,
  scalarMul,
  type ChainClient,
  type KeyPair,
} from "stellar-confidential-token-sdk";

import { auditorSecret } from "../account/keys";
import { noteKeys, notedAuditorKey, notedPayeeKeys } from "./noted-keys";
import { Refusal } from "./refusal";
import { delegationKey, genuineAllowance } from "./spender";

const address = (seed: number) => StrKey.encodeContract(new Uint8Array(32).fill(seed));
const [OWNER, ANN, OMAR] = [address(1), address(2), address(3)];
const ROOT = new Uint8Array(64).fill(7);
const owner = { root: ROOT, address: OWNER };
const randomKey = (): KeyPair["Y"] => scalarMul(randomScalar(), H);
const ownerKey = (epoch: number) => auditorPublicKey(auditorSecret(ROOT, epoch));

/** A chain on which the auditor id of each account is its place in `accounts`. */
function chain(accounts: Record<string, { viewingKey: KeyPair["Y"]; auditorKey: KeyPair["Y"] }>) {
  const places = Object.keys(accounts);
  const client = {
    confidentialBalance: async (who: string) =>
      accounts[who] && {
        viewingPublicKey: accounts[who].viewingKey,
        auditorId: places.indexOf(who),
      },
    auditorKey: async (id: number) => accounts[places[id] ?? ""]?.auditorKey,
  };
  return client as unknown as ChainClient;
}

const accounts = () => ({
  [OWNER]: { viewingKey: randomKey(), auditorKey: ownerKey(0) },
  [ANN]: { viewingKey: randomKey(), auditorKey: randomKey() },
  [OMAR]: { viewingKey: randomKey(), auditorKey: randomKey() },
});

test("the keys that the owner noted are accepted", async () => {
  const all = accounts();
  const noted = await noteKeys(chain(all), owner, [ANN, OMAR]);
  assert.deepEqual(await notedPayeeKeys(chain(all), ANN, noted), all[ANN]);
  assert.deepEqual(await notedPayeeKeys(chain(all), OMAR, noted), all[OMAR]);
  assert.equal(await notedAuditorKey(chain(all), OWNER, noted), all[OWNER]?.auditorKey);
});

test("a key that a server made up is refused", async () => {
  const all = accounts();
  const noted = await noteKeys(chain(all), owner, [ANN]);
  const ann = all[ANN] ?? assert.fail();
  const planted = [
    { ...ann, viewingKey: randomKey() },
    { ...ann, auditorKey: randomKey() },
  ];
  for (const keys of planted)
    await assert.rejects(notedPayeeKeys(chain({ ...all, [ANN]: keys }), ANN, noted), Refusal);
  await assert.rejects(notedPayeeKeys(chain(all), OMAR, noted), Refusal);
  const own = { viewingKey: randomKey(), auditorKey: randomKey() };
  await assert.rejects(notedAuditorKey(chain({ ...all, [OWNER]: own }), OWNER, noted), Refusal);
});

test("an agent goes on after its owner revoked an accountant", async () => {
  const all = accounts();
  const noted = await noteKeys(chain(all), owner, [ANN]);
  const viewingKey = randomKey();
  const later = chain({ ...all, [OWNER]: { viewingKey, auditorKey: ownerKey(3) } });
  assert.ok((await notedAuditorKey(later, OWNER, noted)).equals(ownerKey(3)));
});

test("money set aside under another key than the owner's is refused", () => {
  const vk = randomScalar();
  const key = delegationKey({ vk }, ANN);
  const allowance = { dvk: key, sigmaA: 1n, v: 5n };
  assert.equal(genuineAllowance(allowance, key), allowance);
  assert.throws(() => genuineAllowance({ ...allowance, dvk: randomScalar() }, key));
  assert.notEqual(delegationKey({ vk }, OMAR), key);
});
