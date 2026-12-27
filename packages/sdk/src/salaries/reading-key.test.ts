import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";

import { openPaymentCode, paymentCodeKeys, paymentCodeText } from "../account/payment-code";
import {
  openReadingKey,
  openReadingKeyText,
  readingKeyFor,
  readingKeyText,
  sealReadingKey,
} from "./reading-key";
import { emptySalaryLog, withReadingKey } from "./salaries";

const ROOT = new Uint8Array(64).fill(1);
const COMPANY = StrKey.encodeContract(new Uint8Array(32).fill(2));
const PERSON = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(3)).publicKey();
const ACCOUNT_ROOT = new Uint8Array(64).fill(4);

test("a key that was passed on and the same key as text are one key", async () => {
  const code = openPaymentCode(paymentCodeText(ACCOUNT_ROOT));
  assert(code);
  const sealed = await sealReadingKey(ROOT, COMPANY, PERSON, code);
  const expected = { company: COMPANY, readingKey: readingKeyFor(ROOT, PERSON) };
  assert.deepEqual(await openReadingKey(paymentCodeKeys(ACCOUNT_ROOT), sealed), expected);
  assert.deepEqual(openReadingKeyText(readingKeyText(ROOT, COMPANY, PERSON)), expected);
});

test("a passed key opens for nobody else", async () => {
  const code = openPaymentCode(paymentCodeText(ACCOUNT_ROOT));
  assert(code);
  const sealed = await sealReadingKey(ROOT, COMPANY, PERSON, code);
  const other = paymentCodeKeys(new Uint8Array(64).fill(5));
  assert.equal(await openReadingKey(other, sealed), null);
});

test("text that holds no key is refused", () => {
  const text = readingKeyText(ROOT, COMPANY, PERSON);
  for (const wrong of ["", "hello", text.slice(0, -4), `${text}AAAA`, "A".repeat(text.length)])
    assert.equal(openReadingKeyText(wrong), null, wrong);
});

test("a new key starts the salary log again, and a known one changes nothing", () => {
  const passed = { company: COMPANY, readingKey: readingKeyFor(ROOT, PERSON) };
  const read = withReadingKey({ ...emptySalaryLog(), seen: 7, cursor: "12" }, passed);
  assert.equal(read.seen, 0);
  assert.equal(read.cursor, undefined);
  assert.equal(read.readingKeys.length, 1);
  assert.equal(withReadingKey(read, passed), read);
});
