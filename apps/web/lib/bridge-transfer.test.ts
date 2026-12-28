import assert from "node:assert/strict";
import { test } from "node:test";
import { sourceChain, type SourceChain } from "@sealary/sdk";
import { UnconfirmedTransfer, bridgeAmountError } from "./bridge-transfer";
import { parseUsdc } from "./format";
import { explain } from "./stellar/errors";

const BASE = sourceChain(6) as SourceChain;
const ARC = sourceChain(26) as SourceChain;
const HELD = parseUsdc("20") ?? 0n;

const errorOf = (chain: SourceChain, amount: string, balance: bigint | undefined = HELD) =>
  bridgeAmountError(chain, parseUsdc(amount) ?? 0n, balance);

test("some USDC stays in the wallet where a network takes its fee in USDC", () => {
  assert.match(errorOf(ARC, "20") ?? "", /network fee in USDC/);
  assert.match(errorOf(ARC, "19.95") ?? "", /network fee in USDC/);
  assert.equal(errorOf(ARC, "19.9"), undefined);
  assert.equal(errorOf(BASE, "20"), undefined);
});

test("more than the wallet holds is refused, and an unknown balance refuses nothing", () => {
  assert.match(errorOf(BASE, "20.1") ?? "", /This wallet has 20 USDC/);
  assert.match(errorOf(ARC, "20.1") ?? "", /This wallet has 20 USDC/);
  assert.equal(bridgeAmountError(ARC, HELD, undefined), undefined);
});

test("a transfer that is on its way is never explained as one to try again", () => {
  const text =
    "Your wallet sent the transfer, but Arc Testnet has not confirmed it yet. Do not send it again. History shows it until it arrives.";
  const error = new UnconfirmedTransfer(text, { cause: new Error("Failed to fetch") });
  assert.equal(explain(error), text);
});
