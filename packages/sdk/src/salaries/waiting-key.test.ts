import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { H, ecdh, encryptAmount, randomScalar, scalarMul } from "stellar-confidential-token-sdk";

import { openPaymentCode, paymentCodeKeys, paymentCodeText } from "../account/payment-code";
import {
  KEYS_PER_ROUND,
  SEALED_KEY_BYTES,
  amongDecoys,
  openReadingKey,
  openingKeys,
  readingKeyFor,
  sealPassedKey,
  waitingKeyOf,
} from "./reading-key";
import { isAmount, openSalary, salaryTarget, type SealedAmount } from "./salary-key";
import { openWaitingKey, waitingKey, waitingKeyFor, waitingPlace } from "./waiting-key";

const TOKEN = StrKey.encodeContract(new Uint8Array(32).fill(9));
const ROOT = new Uint8Array(64).fill(1);
const COMPANY = StrKey.encodeContract(new Uint8Array(32).fill(2));
const person = (seed: number) =>
  Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(seed)).publicKey();
const PERSON = person(3);
const ACCOUNT_ROOT = new Uint8Array(64).fill(4);

test("a waiting key opens with its owner's address and with no other", async () => {
  const left = await waitingKeyFor(TOKEN, ROOT, COMPANY, PERSON);
  assert.ok(waitingKey.safeParse(left).success);
  const place = await waitingPlace(TOKEN, PERSON);
  assert.equal(left.slot, place.slot);
  assert.deepEqual(await openWaitingKey(place, left.sealed), {
    company: COMPANY,
    readingKey: waitingKeyOf(readingKeyFor(ROOT, PERSON)),
  });
  const other = await waitingPlace(TOKEN, person(5));
  assert.notEqual(other.slot, place.slot);
  assert.equal(await openWaitingKey(other, left.sealed), null);
  assert.equal(await openWaitingKey(place, "hello"), null);
});

test("a company leaves the same bytes twice, and two companies leave different ones", async () => {
  const left = await waitingKeyFor(TOKEN, ROOT, COMPANY, PERSON);
  assert.deepEqual(await waitingKeyFor(TOKEN, ROOT, COMPANY, PERSON), left);
  const other = await waitingKeyFor(TOKEN, new Uint8Array(64).fill(6), COMPANY, PERSON);
  assert.equal(other.slot, left.slot);
  /** The start of the text is the nonce, which must not repeat for another content. */
  assert.notEqual(other.sealed.slice(0, 16), left.sealed.slice(0, 16));
});

/** What the token publishes of `amount` when the key `openedBy` is to open it. */
function paid(amount: bigint, openedBy: bigint): SealedAmount {
  const [ephemeral, sigma] = [randomScalar(), randomScalar()];
  const { viewingKey } = salaryTarget(PERSON, openedBy, ephemeral);
  const vTilde = encryptAmount(amount, ecdh(ephemeral, viewingKey), sigma);
  return { rE: scalarMul(ephemeral, H), vTilde, sigma };
}

const amountsWith = (readingKey: bigint, sealed: SealedAmount): bigint[] =>
  openingKeys(readingKey)
    .map((key) => openSalary(key, sealed).amount)
    .filter(isAmount);

test("the waiting key opens what was paid before its owner joined, and nothing later", () => {
  const readingKey = readingKeyFor(ROOT, PERSON);
  const waiting = waitingKeyOf(readingKey);
  const early = paid(7n, waiting);
  const later = paid(8n, readingKey);
  assert.deepEqual(amountsWith(readingKey, early), [7n]);
  assert.deepEqual(amountsWith(readingKey, later), [8n]);
  assert.deepEqual(amountsWith(waiting, early), [7n]);
  assert.deepEqual(amountsWith(waiting, later), []);
});

test("a key that the relayer seals reaches its owner, and decoys hide how many went out", async () => {
  const code = openPaymentCode(paymentCodeText(ACCOUNT_ROOT));
  assert.ok(code);
  const passed = { company: COMPANY, readingKey: waitingKeyOf(readingKeyFor(ROOT, PERSON)) };
  const sealed = await sealPassedKey(code, passed);
  const keys = paymentCodeKeys(ACCOUNT_ROOT);
  assert.deepEqual(await openReadingKey(keys, sealed), passed);
  assert.notDeepEqual(await sealPassedKey(code, passed), sealed);
  assert.equal(sealed.length, SEALED_KEY_BYTES);
  for (const count of [0, 1, KEYS_PER_ROUND]) {
    const group = amongDecoys(Array.from({ length: count }, () => sealed));
    assert.equal(group.length, KEYS_PER_ROUND * SEALED_KEY_BYTES);
    const entries = Array.from({ length: KEYS_PER_ROUND }, (_, i) =>
      group.slice(i * SEALED_KEY_BYTES, (i + 1) * SEALED_KEY_BYTES),
    );
    const opened = await Promise.all(entries.map((entry) => openReadingKey(keys, entry)));
    assert.equal(opened.filter(Boolean).length, count);
  }
});
