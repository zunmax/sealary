import assert from "node:assert/strict";
import { test } from "node:test";
import {
  H,
  commit,
  fromBytesBE,
  pointFromBytes,
  randomScalar,
  scalarMul,
  type SpenderTransferEvent,
} from "stellar-confidential-token-sdk";

import type { AccountSecrets } from "../account/keys";
import { auditReceipt, claimReceipt, returnReceipt } from "./salary-receipt";

const AUDITOR = 77n;
const viewing = randomScalar();
const account = { keys: { PVK: scalarMul(viewing, H) } } as Pick<AccountSecrets, "keys">;

/** The event of a receipt when the token adds `added` to the balance, blinded with `blinding`. */
function eventOf(data: Uint8Array, added: bigint, blinding: bigint) {
  const { x, y } = commit(added, blinding).toAffine();
  const event = {
    rE: pointFromBytes(data.slice(0, 64)),
    vTilde: fromBytesBE(data.slice(64, 96)),
    sigmaANew: fromBytesBE(data.slice(96, 128)),
    vAudS: x,
    aAudS: y,
  } as SpenderTransferEvent;
  return { note: data.slice(128), event };
}

test("an accountant reads the amount of a claimed salary, and a false one is noticed", () => {
  const { data, received } = claimReceipt(account, AUDITOR, { amount: 500n, blinding: 9n });
  const { note, event } = eventOf(data, 500n, received.blinding);
  assert.equal(auditReceipt(note, AUDITOR, event), 500n);
  const other = eventOf(data, 501n, received.blinding);
  assert.throws(() => auditReceipt(note, AUDITOR, other.event), /false amount/);
});

test("the same holds for a salary that a company took back", () => {
  const data = returnReceipt(account, AUDITOR, { amount: 500n, blinding: 9n });
  const { note, event } = eventOf(data, 500n, 9n);
  assert.equal(auditReceipt(note, AUDITOR, event), 500n);
  assert.throws(() => auditReceipt(note, AUDITOR, eventOf(data, 499n, 9n).event), /false amount/);
});
