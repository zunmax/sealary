import assert from "node:assert/strict";
import { test } from "node:test";
import { Address, xdr } from "@stellar/stellar-sdk";

import { SealaryClient } from "../stellar/network";
import {
  MIN_TRANSFER,
  NotATransfer,
  SOURCE_CHAINS,
  TooManyBurns,
  burnOrigin,
  sourceChain,
} from "./bridge";
import { sendFromChain, waitForReceipt, type EthereumProvider } from "./evm";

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

/** A wallet that answers each method with what `answers` holds for it. */
function walletWith(answers: Record<string, () => unknown>): EthereumProvider {
  return {
    request: async ({ method }) => answers[method]?.(),
    on: () => undefined,
    removeListener: () => undefined,
  };
}

const burnOf = (domain: number, amount: bigint) => ({
  chain: sourceChain(domain) ?? SOURCE_CHAINS[0],
  from: `0x${"11".repeat(20)}`,
  amount,
  circleFeeLimit: 0n,
  recipient: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
});

test("too little for the bridge's fee is refused before the wallet is asked", async () => {
  const sending = sendFromChain(client, walletWith({}), burnOf(6, MIN_TRANSFER - 10n), () => {});
  await assert.rejects(sending, /at least 1 USDC/);
});

test("where USDC pays the network fees, some of it has to stay in the wallet", async () => {
  const wallet = walletWith({
    eth_chainId: () => "0x4cef52",
    eth_call: () => `0x${(MIN_TRANSFER / 10n).toString(16)}`,
  });
  const sending = sendFromChain(client, wallet, burnOf(26, MIN_TRANSFER), () => {});
  await assert.rejects(sending, /Keep at least 0\.10 USDC/);
});

test("a read that fails does not end the wait for a transaction", async (t) => {
  t.mock.method(globalThis, "setTimeout", (next: () => void) => setImmediate(next));
  let asked = 0;
  const wallet = walletWith({
    eth_getTransactionReceipt: () => {
      if (++asked === 1) throw new Error("Failed to fetch");
      return { status: "0x1" };
    },
  });
  assert.equal(await waitForReceipt(wallet, "0xab"), true);
  assert.equal(asked, 2);
});
