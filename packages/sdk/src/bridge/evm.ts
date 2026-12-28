import { StrKey } from "@stellar/stellar-sdk";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { z } from "zod";

import { plainStroops } from "../agents/amounts";
import { toHex, utf8 } from "../crypto/encryption";
import type { SealaryClient } from "../stellar/network";
import { parseFrom } from "../stellar/outside-data";
import {
  FAST_FINALITY,
  MIN_TRANSFER,
  REQUEST_TIMEOUT_MS,
  STELLAR_DOMAIN,
  STROOPS_PER_UNIT,
  networkFeeReserve,
  recipientHook,
  sourceUnits,
  type SourceChain,
} from "./bridge";

/** Numbers, hashes and addresses all travel as hex text (EIP-1474). */
const hexText = z.string().regex(/^0x[0-9a-f]*$/i);
const callAnswer = z.object({ result: hexText.optional() });
const accountList = z.array(hexText);
const receiptAnswer = z.object({ status: hexText }).nullable();
const providerError = z.object({ code: z.number() });

type AccountsListener = (accounts: string[]) => void;

/** What every Ethereum wallet offers a page (EIP-1193). */
export type EthereumProvider = {
  request(call: { method: string; params?: unknown[] }): Promise<unknown>;
  on(event: "accountsChanged", listener: AccountsListener): unknown;
  removeListener(event: "accountsChanged", listener: AccountsListener): unknown;
};

/** Circle's burn contract, at the same address on every source chain. */
const TOKEN_MESSENGER = "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA";

const RECEIPT_POLL_MS = 2_000;
const RECEIPT_TIMEOUT_MS = 5 * 60_000;

/** The wallet does not know this chain yet (EIP-3085). */
const UNKNOWN_CHAIN = 4902;

const quantity = (value: number): string => `0x${value.toString(16)}`;

/** The first 4 bytes of the signature's hash, which name a function in a call. */
const selector = (signature: string): string => toHex(keccak_256(utf8(signature)).subarray(0, 4));
const word = (value: bigint | number): string => value.toString(16).padStart(64, "0");
const addressWord = (address: string): string => address.slice(2).toLowerCase().padStart(64, "0");

const approveData = (amount: bigint): string =>
  `0x${selector("approve(address,uint256)")}${addressWord(TOKEN_MESSENGER)}${word(amount)}`;
const balanceData = (account: string): string =>
  `0x${selector("balanceOf(address)")}${addressWord(account)}`;

/** The USDC `account` holds on `chain`, in stroops, read from the chain's public server, whichever chain the wallet is on. */
export async function sourceBalance(chain: SourceChain, account: string): Promise<bigint> {
  const call = {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_call",
    params: [{ to: chain.usdc, data: balanceData(account) }, "latest"],
  };
  const res = await fetch(chain.rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(call),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const { result } = parseFrom(chain.name, callAnswer, await res.json());
  if (!res.ok || !result) throw new Error(`${chain.name} did not give the balance.`);
  return BigInt(result) * STROOPS_PER_UNIT;
}

/** The burn: USDC for `recipient` that only Sealary's bridge contract can mint and pay out. Amounts have 6 decimals. */
function burnData(
  client: SealaryClient,
  chain: SourceChain,
  amount: bigint,
  maxFee: bigint,
  recipient: string,
): string {
  const bridge = toHex(StrKey.decodeContract(client.deployment.bridge.contract));
  const hook = recipientHook(client, recipient);
  const head = [
    word(amount),
    word(STELLAR_DOMAIN),
    bridge,
    addressWord(chain.usdc),
    bridge,
    word(maxFee),
    word(FAST_FINALITY),
  ];
  /** The hook is the eighth argument and has no fixed size, so its place in the list holds its offset. */
  const tail = [
    word((head.length + 1) * 32),
    word(hook.length),
    toHex(hook).padEnd(Math.ceil(hook.length / 32) * 64, "0"),
  ];
  return `0x${selector("depositForBurnWithHook(uint256,uint32,bytes32,address,bytes32,uint256,uint32,bytes)")}${head.join("")}${tail.join("")}`;
}

/** The accounts the wallet shares already, the one in use first. The wallet does not ask its owner. */
export const sharedAccounts = async (provider: EthereumProvider): Promise<string[]> =>
  parseFrom("The wallet", accountList, await provider.request({ method: "eth_accounts" }));

/** Returns the account in use. The wallet asks its owner only when it is locked or has not shared an account yet. */
export async function connectSource(provider: EthereumProvider): Promise<string> {
  const answer = await provider.request({ method: "eth_requestAccounts" });
  const [account] = parseFrom("The wallet", accountList, answer);
  if (!account) throw new Error("The wallet shared no account.");
  return account;
}

/** Switches the wallet to `chain`, adding the chain when it is missing. */
export async function switchSource(provider: EthereumProvider, chain: SourceChain): Promise<void> {
  const chainId = quantity(chain.chainId);
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (e) {
    if (providerError.safeParse(e).data?.code !== UNKNOWN_CHAIN) throw e;
    const added = {
      chainId,
      chainName: chain.name,
      nativeCurrency: { ...chain.gas, decimals: 18 },
      rpcUrls: [chain.rpcUrl],
      blockExplorerUrls: [chain.explorerUrl],
    };
    await provider.request({ method: "wallet_addEthereumChain", params: [added] });
  }
}

/** Circle's contracts have the same addresses on every chain, so only this check catches a wallet on another one. */
async function assertChain(provider: EthereumProvider, chain: SourceChain): Promise<void> {
  if (Number(await provider.request({ method: "eth_chainId" })) !== chain.chainId) {
    throw new Error(
      `The wallet is not on ${chain.name}, so nothing was sent. Switch its network and try again.`,
    );
  }
}

/** Waits until `hash` is in a block and returns whether it succeeded; a failed transaction changed nothing. A read that
fails says nothing about the transaction, so it is asked again. */
export async function waitForReceipt(provider: EthereumProvider, hash: string): Promise<boolean> {
  const deadline = Date.now() + RECEIPT_TIMEOUT_MS;
  let cause: unknown;
  while (Date.now() < deadline) {
    try {
      const call = { method: "eth_getTransactionReceipt", params: [hash] };
      const receipt = parseFrom("The wallet", receiptAnswer, await provider.request(call));
      if (receipt) return Number(receipt.status) === 1;
    } catch (e) {
      cause = e;
    }
    await new Promise((resolve) => setTimeout(resolve, RECEIPT_POLL_MS));
  }
  throw new Error(
    `The transaction is not confirmed yet (${hash}). Check it in your wallet before trying again.`,
    { cause },
  );
}

/** `amount` and `circleFeeLimit` are in stroops; `recipient` is the Stellar address to pay. `amount` is at least
{@link MIN_TRANSFER}, since Sealary's fee, which `bridgeFee` tells, would take most or all of less. */
export type Burn = {
  chain: SourceChain;
  from: string;
  amount: bigint;
  circleFeeLimit: bigint;
  recipient: string;
};

/** Burns USDC on the source chain, asking first for the allowance Circle's contract needs, and returns the transaction's
hash as soon as the wallet sent it: the hash is what the USDC is later claimed with. */
export async function sendFromChain(
  client: SealaryClient,
  provider: EthereumProvider,
  { chain, from, amount, circleFeeLimit, recipient }: Burn,
  onStep: (step: string) => void,
): Promise<string> {
  if (amount < MIN_TRANSFER)
    throw new Error(`Send at least ${plainStroops(MIN_TRANSFER)} USDC from another network.`);
  const units = sourceUnits(amount);
  const maxFee = sourceUnits(circleFeeLimit);
  if (units === null || maxFee === null) throw new Error("USDC has 6 decimals on this chain.");
  /** Built first, so a recipient that cannot be paid is refused before the wallet approves anything. */
  const burn = burnData(client, chain, units, maxFee, recipient);
  await assertChain(provider, chain);

  /** Asks the wallet for one value in hex. */
  const ask = async (method: string, params: unknown[]): Promise<string> =>
    parseFrom("The wallet", hexText, await provider.request({ method, params }));
  const read = async (data: string): Promise<bigint> =>
    BigInt(await ask("eth_call", [{ to: chain.usdc, data }, "latest"]));
  const send = (to: string, data: string) => ask("eth_sendTransaction", [{ from, to, data }]);

  const balance = (await read(balanceData(from))) * STROOPS_PER_UNIT;
  if (balance < amount)
    throw new Error(`This wallet does not have that much USDC on ${chain.name}.`);
  const reserve = networkFeeReserve(chain);
  if (balance < amount + reserve)
    throw new Error(
      `Keep at least ${plainStroops(reserve)} USDC in this wallet, because ${chain.name} takes its network fees in USDC.`,
    );
  const allowance = await read(
    `0x${selector("allowance(address,address)")}${addressWord(from)}${addressWord(TOKEN_MESSENGER)}`,
  );
  if (allowance < units) {
    onStep("Approve the amount in your wallet");
    const approval = await send(chain.usdc, approveData(units));
    onStep("Waiting for the approval");
    if (!(await waitForReceipt(provider, approval)))
      throw new Error(`The approval failed on ${chain.name}, so nothing was sent. Try again.`);
    await assertChain(provider, chain);
  }
  onStep("Confirm the transfer in your wallet");
  return send(TOKEN_MESSENGER, burn);
}
