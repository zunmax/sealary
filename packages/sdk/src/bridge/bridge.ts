import { Operation, StrKey, scValToNative, xdr } from "@stellar/stellar-sdk";
import { fromBytesBE, type Signer } from "stellar-confidential-token-sdk";
import { z } from "zod";

import { fromHex, toHex, utf8 } from "../crypto/encryption";
import type { SealaryClient } from "../stellar/network";
import { parseFrom } from "../stellar/outside-data";
import { submitOperations } from "../stellar/tx";

/** USDC from other chains, over Circle's CCTP. The sender burns USDC for Sealary's bridge contract and names the
recipient; Circle signs a message about the burn; and anyone, usually the keeper, hands that message to the bridge,
which mints the USDC, pays the recipient and keeps Sealary's fee. */

/** A chain USDC can come from, with its addresses on that chain. */
export type SourceChain = {
  /** Circle's number for the chain. */
  domain: number;
  name: string;
  chainId: number;
  usdc: string;
  rpcUrl: string;
  explorerUrl: string;
  /** The coin that pays the chain's network fees. */
  gas: { name: string; symbol: string };
};

const ETHER = { name: "Ether", symbol: "ETH" };

/** USDC addresses are those on developers.circle.com/stablecoins/usdc-contract-addresses. */
export const SOURCE_CHAINS: [SourceChain, ...SourceChain[]] = [
  {
    domain: 6,
    name: "Base Sepolia",
    chainId: 84532,
    usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    rpcUrl: "https://sepolia.base.org",
    explorerUrl: "https://base-sepolia.blockscout.com",
    gas: ETHER,
  },
  {
    domain: 0,
    name: "Ethereum Sepolia",
    chainId: 11155111,
    usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    explorerUrl: "https://sepolia.etherscan.io",
    gas: ETHER,
  },
  {
    domain: 3,
    name: "Arbitrum Sepolia",
    chainId: 421614,
    usdc: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
    rpcUrl: "https://sepolia-rollup.arbitrum.io/rpc",
    explorerUrl: "https://sepolia.arbiscan.io",
    gas: ETHER,
  },
  {
    domain: 26,
    name: "Arc Testnet",
    chainId: 5042002,
    usdc: "0x3600000000000000000000000000000000000000",
    rpcUrl: "https://rpc.testnet.arc.io",
    explorerUrl: "https://explorer.testnet.arc.io",
    gas: { name: "USDC", symbol: "USDC" },
  },
];

/** The chain that Circle gives the number `domain`, if USDC can come from it. */
export const sourceChain = (domain: number): SourceChain | undefined =>
  SOURCE_CHAINS.find((chain) => chain.domain === domain);

/** Circle's number for Stellar. */
export const STELLAR_DOMAIN = 27;

/** Circle's `TokenMessengerMinter`, which mints USDC on Stellar, from developers.circle.com/cctp/references/stellar-contracts. */
const TOKEN_MINTER = "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP";

const CIRCLE_API = "https://iris-api-sandbox.circle.com";
export const REQUEST_TIMEOUT_MS = 10_000;

/** USDC has 6 decimals on the source chains and 7 on Stellar; amounts here are always in Stellar's. */
export const STROOPS_PER_UNIT = 10n;

/** The least that may be sent, in stroops: 1 USDC. */
export const MIN_TRANSFER = 10_000_000n;

/** What a wallet has to keep for network fees when it sends USDC from `chain`, in stroops: 0.1 USDC where USDC pays them.
On Arc, an approval and a transfer cost under 0.01 USDC at its lowest gas price. */
export const networkFeeReserve = ({ gas }: SourceChain): bigint =>
  gas.symbol === "USDC" ? 1_000_000n : 0n;

/** Asks for Circle's confirmation within seconds, rather than after the source chain is final. */
export const FAST_FINALITY = 1000;

/** An amount in the 6-decimal units of the source chains; `null` when it uses the seventh decimal. */
export const sourceUnits = (stroops: bigint): bigint | null =>
  stroops % STROOPS_PER_UNIT === 0n ? stroops / STROOPS_PER_UNIT : null;

/** `BridgeError` codes of `contracts/bridge`. */
export const BRIDGE_ERRORS: Record<number, string> = {
  1: "This transfer names no Stellar address that Sealary can pay.",
  2: "This transfer brought no USDC to Sealary.",
};

/** Sealary's fee on `stroops` that arrive, as `contracts/bridge` computes it: all of an amount below the lowest fee. */
export function bridgeFee({ deployment: { bridge } }: SealaryClient, stroops: bigint): bigint {
  const share = (stroops * BigInt(bridge.feeBps)) / 10_000n;
  const lowest = BigInt(bridge.minFee);
  const fee = share > lowest ? share : lowest;
  return fee < stroops ? fee : stroops;
}

async function circle(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${CIRCLE_API}${path}`, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch((e) => {
    throw new Error("Circle did not answer. Check your connection and try again.", { cause: e });
  });
}

const burnFees = z.array(z.object({ finalityThreshold: z.number(), minimumFee: z.number() }));

const hexBytes = z.string().regex(/^0x([0-9a-f]{2})+$/i);
const circleMessages = z.object({ messages: z.array(z.looseObject({ status: z.string() })) });
/** What a message has once its status is `complete`. */
const signedMessage = z.object({ message: hexBytes, attestation: hexBytes });

/** Circle's fee for confirming a transfer from `chain` within seconds, in hundredths of a percent. */
export async function circleFeeBps(chain: SourceChain): Promise<number> {
  const res = await circle(`/v2/burn/USDC/fees/${chain.domain}/${STELLAR_DOMAIN}`);
  if (!res.ok)
    throw new Error(`Circle did not give its fee (HTTP ${res.status}). Try again in a moment.`);
  const fast = parseFrom("Circle", burnFees, await res.json()).find(
    (fee) => fee.finalityThreshold === FAST_FINALITY,
  );
  if (!fast) throw new Error(`Circle takes no transfers from ${chain.name} right now.`);
  return fast.minimumFee;
}

/** The most Circle may take from `stroops`: its fee with a fifth on top, in case the fee rises before the transfer is
sent. Circle takes only the fee itself, and confirms slowly and for free when this is too low. */
export function circleFeeLimit(stroops: bigint, bps: number): bigint {
  /** The fee has decimals, such as 1.3, so it is counted in thousandths. */
  const share = stroops * BigInt(Math.ceil(bps * 1200));
  const units = (share + 99_999_999n) / 100_000_000n;
  return units * STROOPS_PER_UNIT;
}

/** The recipient's address in Circle's forwarding format: 24 zero bytes, version 0, the length, the address as text. */
export function recipientHook({ deployment }: SealaryClient, recipient: string): Uint8Array {
  if (!StrKey.isValidEd25519PublicKey(recipient) && !StrKey.isValidContract(recipient))
    throw new Error("The recipient is not a Stellar address.");
  /** The bridge would keep all of it, since it cannot tell USDC sent to itself from its fees. */
  if (recipient === deployment.bridge.contract)
    throw new Error("The bridge cannot be the recipient. Enter the address to pay.");
  const hook = new Uint8Array(32 + recipient.length);
  new DataView(hook.buffer).setUint32(28, recipient.length);
  hook.set(utf8(recipient), 32);
  return hook;
}

/** A transfer on its way, named by the transaction that burned the USDC. */
export type Transfer = { domain: number; hash: string };

/** A burn that Circle has signed. */
export type SignedBurn = { message: Uint8Array; attestation: Uint8Array };

/** One transaction can hold several burns. `undelivered` are those that are signed and not paid out yet, and
`isConfirming` says whether Circle has more to sign. With neither, everything has arrived. `isSeen` is false while
Circle does not know the transaction, which may not exist. */
export type TransferStatus = {
  undelivered: SignedBurn[];
  isConfirming: boolean;
  isSeen: boolean;
};

/** Circle sees a transaction within minutes of its block, so one it has not seen after this long is lost. */
export const LOST_AFTER_SECONDS = 2 * 3600;

/** A transaction that burned nothing for Sealary's bridge. */
export class NotATransfer extends Error {
  override readonly name = "NotATransfer";
}

/** A transaction with more burns than the caller of {@link transferStatus} takes. */
export class TooManyBurns extends Error {
  override readonly name = "TooManyBurns";
}

/** Offsets in a CCTP message: a 148-byte header, then the burn message. */
const AT = {
  sourceDomain: 4,
  destinationDomain: 8,
  nonce: 12,
  handler: 76,
  destinationCaller: 108,
  mintRecipient: 148 + 36,
  amount: 148 + 68,
  expiresAt: 148 + 196,
  hook: 148 + 228,
};

const uint32 = (message: Uint8Array, at: number): number =>
  new DataView(message.buffer, message.byteOffset, message.length).getUint32(at);
const uint256 = (message: Uint8Array, at: number): bigint =>
  fromBytesBE(message.subarray(at, at + 32));

/** Whether `message` mints USDC to the bridge. Circle also signs messages that call any other contract, with a body
its sender made up, and whoever delivers one pays for what that contract does. */
function isForBridge(client: SealaryClient, message: Uint8Array): boolean {
  const names = (at: number, contract: string) =>
    StrKey.encodeContract(message.subarray(at, at + 32)) === contract;
  const bridge = client.deployment.bridge.contract;
  return (
    message.length > AT.hook &&
    uint32(message, AT.destinationDomain) === STELLAR_DOMAIN &&
    names(AT.handler, TOKEN_MINTER) &&
    names(AT.destinationCaller, bridge) &&
    names(AT.mintRecipient, bridge)
  );
}

/** What a payout of the bridge came from: Circle's number of the source chain, and the stroops sent there, before fees. */
export type BurnOrigin = { domain: number; amount: bigint };

/** The origin of what the contract call `args` paid out: the contract, its function, then the function's own arguments.
`null` when it is not a delivery by the bridge. */
export function burnOrigin(client: SealaryClient, args: xdr.ScVal[]): BurnOrigin | null {
  const [contract, method, message] = args;
  /** Anyone can call the bridge through a contract of their own, whose arguments can be values that do not convert. */
  if (
    contract?.type !== "scvAddress" ||
    scValToNative(contract) !== client.deployment.bridge.contract ||
    method?.type !== "scvSymbol" ||
    scValToNative(method) !== "deliver" ||
    message?.type !== "scvBytes"
  )
    return null;
  const burn = scValToNative(message) as Uint8Array;
  if (burn.length <= AT.hook) return null;
  return {
    domain: uint32(burn, AT.sourceDomain),
    amount: uint256(burn, AT.amount) * STROOPS_PER_UNIT,
  };
}

/** Where a transfer is now, from Circle and from Stellar. Burns of less than `smallest` stroops are left out, and a
transaction with more than `most` others is refused. */
export async function transferStatus(
  client: SealaryClient,
  { domain, hash }: Transfer,
  { smallest = 0n, most = Infinity }: { smallest?: bigint; most?: number } = {},
): Promise<TransferStatus> {
  const res = await circle(`/v2/messages/${domain}?transactionHash=${encodeURIComponent(hash)}`);
  /** Circle answers 404 until it has seen the transaction. */
  if (res.status === 404) return { undelivered: [], isConfirming: true, isSeen: false };
  if (!res.ok)
    throw new Error(
      `Circle did not answer about this transfer (HTTP ${res.status}). Try again in a moment.`,
    );
  const { messages } = parseFrom("Circle", circleMessages, await res.json());
  const signed = messages.filter((m) => m.status === "complete");
  const isConfirming = signed.length < messages.length;
  const own = signed
    .map((m) => parseFrom("Circle", signedMessage, m))
    .map((m) => ({
      message: fromHex(m.message.slice(2)),
      attestation: fromHex(m.attestation.slice(2)),
    }))
    .filter(({ message }) => isForBridge(client, message));
  if (own.length === 0 && !isConfirming)
    throw new NotATransfer("This transaction sent no USDC to Sealary.");
  const wanted = own.filter(
    ({ message }) => uint256(message, AT.amount) * STROOPS_PER_UNIT >= smallest,
  );
  if (wanted.length > most) throw new TooManyBurns(`It holds more than ${most} transfers.`);
  const delivered = await Promise.all(wanted.map(({ message }) => isDelivered(client, message)));
  return { undelivered: wanted.filter((_, i) => !delivered[i]), isConfirming, isSeen: true };
}

async function isDelivered(client: SealaryClient, message: Uint8Array): Promise<boolean> {
  const nonce = xdr.ScVal.scvBytes(message.subarray(AT.nonce, AT.nonce + 32));
  return scValToNative(
    await client.simulate(client.deployment.bridge.transmitter, "is_nonce_used", [nonce]),
  ) as boolean;
}

/** Hands an undelivered burn to the bridge contract, which pays its recipient. `signer` only pays the network fee. */
export async function deliverTransfer(
  client: SealaryClient,
  signer: Signer,
  { message, attestation }: SignedBurn,
): Promise<void> {
  const expiresAt = uint256(message, AT.expiresAt);
  if (expiresAt > 0n && expiresAt <= BigInt(await client.latestLedger())) {
    /** A fast confirmation lasts about a day. Circle signs the same burn again on request, at any time. */
    const nonce = toHex(message.subarray(AT.nonce, AT.nonce + 32));
    const res = await circle(`/v2/reattest/0x${nonce}`, { method: "POST" });
    if (!res.ok)
      throw new Error(
        `Circle did not confirm this transfer again (HTTP ${res.status}). Try again in a moment.`,
      );
    throw new Error(
      "Circle's confirmation had expired, so a new one was requested. Try again in a few minutes.",
    );
  }
  const operation = Operation.invokeContractFunction({
    contract: client.deployment.bridge.contract,
    function: "deliver",
    args: [xdr.ScVal.scvBytes(message), xdr.ScVal.scvBytes(attestation)],
  });
  await submitOperations(client, signer, [operation], "Delivering the USDC");
}
