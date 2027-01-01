import {
  MIN_TRANSFER,
  bridgeFee,
  circleFeeBps,
  circleFeeLimit,
  connectSource,
  ensureUsdcTrustline,
  networkFeeReserve,
  sendFromChain,
  sourceUnits,
  switchSource,
  transferStatus,
  waitForReceipt,
  type SourceChain,
  type Transfer,
} from "@sealary/sdk";
import type { EthereumConnection } from "./ethereum-wallets";
import { formatStroops } from "./format";
import type { Progress } from "./payroll-run";
import { ensureFunded } from "./stellar/ensure-account";
import { requestDelivery } from "./stellar/keeper";
import type { ReadySession } from "./stellar/session";

/** Why `amount` cannot be sent from `chain`, where the wallet holds `balance`; `undefined` when it can, or when the balance is unknown. */
export function bridgeAmountError(
  chain: SourceChain,
  amount: bigint,
  balance: bigint | undefined,
): string | undefined {
  if (amount < MIN_TRANSFER)
    return `Enter an amount of at least ${formatStroops(MIN_TRANSFER)} USDC.`;
  if (sourceUnits(amount) === null)
    return `Use up to 6 decimals. USDC on ${chain.name} has no more.`;
  if (balance === undefined) return;
  if (amount > balance) return `This wallet has ${formatStroops(balance)} USDC on ${chain.name}.`;
  const reserve = networkFeeReserve(chain);
  if (amount > balance - reserve)
    return `${chain.name} takes its network fee in USDC, so leave at least ${formatStroops(reserve)} USDC in this wallet.`;
}

/** The transfer was sent, and only its confirmation or arrival was not seen. Sending the amount again would send it twice. */
export class UnconfirmedTransfer extends Error {}

type BridgeOrder = {
  source: NonNullable<EthereumConnection["connected"]>;
  chain: SourceChain;
  amount: bigint;
  /** Called as soon as the Ethereum wallet has sent the transfer, before its chain confirms it. */
  onSent(transfer: Transfer, amount: bigint): void;
  /** Called when the chain rejected a transfer that was reported as sent. */
  onFailed(hash: string): void;
};

/** A transfer on its way, and the least that arrives of it, in stroops. */
type SentUsdc = { transfer: Transfer; received: bigint };

/** Sends USDC from another network to the connected Stellar wallet; the Ethereum wallet asks its owner to approve. */
export async function bridgeUsdc(
  { client, signer, address }: ReadySession,
  { source, chain, amount, onSent, onFailed }: BridgeOrder,
  progress: Progress,
): Promise<SentUsdc> {
  const { provider } = source.wallet;
  await ensureFunded(client, address, progress);
  /** Without the trustline the USDC could not be paid out, so it comes before anything leaves the other chain. */
  progress("Checking the USDC trustline");
  await ensureUsdcTrustline(client, signer);
  progress(`Switching to ${chain.name}`);
  /** Asked again, since a wallet can lock itself or change account without telling the page. */
  const from = await connectSource(provider);
  if (from.toLowerCase() !== source.account.toLowerCase()) {
    throw new Error(
      "The wallet is on another account now, so nothing was sent. Check the account and send again.",
    );
  }
  await switchSource(provider, chain);
  const limit = circleFeeLimit(amount, await circleFeeBps(chain));
  const hash = await sendFromChain(
    client,
    provider,
    { chain, from, amount, circleFeeLimit: limit, recipient: address },
    progress,
  );
  const transfer = { domain: chain.domain, hash };
  onSent(transfer, amount);
  progress("Waiting for the chain");
  await requestDelivery(transfer);
  const isConfirmed = await waitForReceipt(provider, hash).catch((e: unknown) => {
    throw new UnconfirmedTransfer(
      `Your wallet sent the transfer, but ${chain.name} has not confirmed it yet. Do not send it again. History shows it until it arrives.`,
      { cause: e },
    );
  });
  if (!isConfirmed) {
    onFailed(hash);
    throw new Error(`The transfer failed on ${chain.name}, and no USDC left your wallet.`);
  }
  return { transfer, received: amount - limit - bridgeFee(client, amount - limit) };
}

const ARRIVAL_POLL_MS = 5_000;
/** Circle signs a transfer in about two minutes, or in twenty when it is busy. */
const ARRIVAL_LIMIT_MS = 25 * 60_000;

/** Waits until `transfer` is paid out to the connected Stellar wallet. */
export async function waitForArrival(
  { client }: ReadySession,
  transfer: Transfer,
  progress: Progress,
): Promise<void> {
  progress("Waiting for the USDC");
  const end = Date.now() + ARRIVAL_LIMIT_MS;
  while (Date.now() < end) {
    /** A check that fails says nothing about the transfer, so the next one decides. */
    const status = await transferStatus(client, transfer).catch(() => null);
    if (status && status.undelivered.length === 0 && !status.isConfirming) return;
    await new Promise((resolve) => setTimeout(resolve, ARRIVAL_POLL_MS));
  }
  throw new UnconfirmedTransfer(
    "The USDC is still on its way. History shows it, and you can convert it from your wallet once it arrives.",
  );
}
