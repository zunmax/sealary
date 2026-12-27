import assert from "node:assert/strict";
import { test } from "node:test";
import { Address, xdr } from "@stellar/stellar-sdk";

import { SealaryClient } from "../stellar/network";
import { NotATransfer, TooManyBurns, burnOrigin } from "./bridge";

const client = new SealaryClient();
const bridge = new Address(client.deployment.bridge.contract).toScVal();

const deliver = (message: xdr.ScVal) => [bridge, xdr.ScVal.scvSymbol("deliver"), message];

test("a delivery tells which network its USDC came from", () => {
  const message = new Uint8Array(400);
  message[7] = 6;
  message[148 + 99] = 5;
  assert.equal(burnOrigin(client, deliver(xdr.ScVal.scvBytes(message)))?.domain, 6);
});

test("the bridge errors carry their own name", () => {
  assert.equal(new NotATransfer("x").name, "NotATransfer");
  assert.equal(new TooManyBurns("x").name, "TooManyBurns");
});

test("a stranger's call with made-up arguments is not a delivery, and stops nothing", () => {
  /** A value that cannot become the key of a plain object. */
  const key = xdr.ScVal.scvVec([xdr.ScVal.scvVoid()]);
  const crafted = xdr.ScVal.scvMap([new xdr.ScMapEntry({ key, val: key })]);
  assert.equal(burnOrigin(client, deliver(crafted)), null);
  assert.equal(burnOrigin(client, [crafted, crafted, crafted]), null);
  assert.equal(burnOrigin(client, deliver(xdr.ScVal.scvBytes(new Uint8Array(3)))), null);
  assert.equal(burnOrigin(client, []), null);
});
