import { Asset, Keypair, Operation, xdr } from "@stellar/stellar-sdk";
import type { Signer } from "stellar-confidential-token-sdk";

import { repeatIfLost } from "./http";
import type { Network, SealaryClient } from "./network";
import { submitOperations } from "./tx";

export type WalletBalances = {
  /** Public balances in stroops (7 decimals). */
  xlm: bigint;
  /** The part of `xlm` that can leave the account: without the reserve Stellar locks in it and a little for the fee. */
  spareXlm: bigint;
  usdc: bigint;
  hasTrustline: boolean;
  isFunded: boolean;
};

/** XLM, in stroops, that Stellar locks in an account for each entry it holds; the account itself counts as two. */
const BASE_RESERVE = 5_000_000n;
/** Kept for the network fee of the payment that takes the rest out. */
const FEE_MARGIN = 1_000_000n;

/** Error codes of the USDC contract, which is Stellar's built-in asset contract. */
export const USDC_ERRORS: Record<number, string> = {
  10: "There is not enough USDC for this.",
  11: "Circle does not allow this address to hold or move USDC.",
  13: "The receiving wallet cannot hold USDC yet. Add its USDC trustline first.",
};

/** A decimal string from Horizon, such as "12.5000000", in stroops. */
export const toStroops = (amount: string): bigint => {
  const [whole = "0", frac = ""] = amount.split(".");
  return BigInt(whole) * 10_000_000n + BigInt(frac.padEnd(7, "0").slice(0, 7));
};

/** An amount in stroops as the decimal string that classic Stellar operations and Horizon take. */
export const decimalAmount = (stroops: bigint): string =>
  `${stroops / 10_000_000n}.${(stroops % 10_000_000n).toString().padStart(7, "0")}`;

/** Public XLM and USDC balances of a Stellar account. Read from RPC, which also confirms transactions, so they include the
last one it confirmed; Horizon can lag a few seconds behind. */
export async function walletBalances(
  client: SealaryClient,
  account: string,
): Promise<WalletBalances> {
  const accountId = Keypair.fromPublicKey(account).xdrAccountId();
  const { entries } = await client.server.getLedgerEntries(
    xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })),
    xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({ accountId, asset: usdcAsset(client).toTrustLineXdrObject() }),
    ),
  );
  const values = entries.map((entry) => entry.val);
  const wallet = values.find((val) => val.type === "account")?.account;
  const trustline = values.find((val) => val.type === "trustline")?.trustLine;
  const spare = wallet ? wallet.balance - lockedXlm(wallet) - FEE_MARGIN : 0n;
  return {
    xlm: wallet?.balance ?? 0n,
    spareXlm: spare > 0n ? spare : 0n,
    usdc: trustline?.balance ?? 0n,
    hasTrustline: trustline !== undefined,
    isFunded: wallet !== undefined,
  };
}

/** XLM, in stroops, that cannot leave `wallet`: the reserve for its entries, and what its open sell offers promise. */
function lockedXlm(wallet: xdr.AccountEntry): bigint {
  const v1 = wallet.ext.type === "v1" ? wallet.ext.v1 : null;
  const v2 = v1?.ext.type === "v2" ? v1.ext.v2 : null;
  const entries = 2 + wallet.numSubEntries + (v2?.numSponsoring ?? 0) - (v2?.numSponsored ?? 0);
  return BigInt(entries) * BASE_RESERVE + (v1?.liabilities.selling ?? 0n);
}

/** Asks the network's Friendbot to create and fund a test account with 10 000 XLM. */
export async function friendbot(network: Network, account: string): Promise<void> {
  if (!network.friendbotUrl)
    throw new Error("This network has no Friendbot. Send XLM to the account instead.");
  const url = `${network.friendbotUrl}?addr=${encodeURIComponent(account)}`;
  /** `fetch` reports a broken connection as a TypeError. */
  const r = await repeatIfLost(
    () => fetch(url, { signal: AbortSignal.timeout(30_000) }),
    (e) => e instanceof TypeError,
  );
  /** Friendbot refuses an account that it funded before, such as by a request whose answer was lost. */
  if (!r.ok && !/createAccountAlreadyExist|already funded/.test(await r.text()))
    throw new Error(`Friendbot could not fund the account (HTTP ${r.status}).`);
}

const usdcAsset = ({ deployment: { usdc } }: SealaryClient): Asset =>
  new Asset(usdc.code, usdc.issuer);

/** Adds the USDC trustline the account needs before it can hold public USDC; does nothing when it exists. */
export async function ensureUsdcTrustline(client: SealaryClient, signer: Signer): Promise<void> {
  if ((await walletBalances(client, signer.publicKey)).hasTrustline) return;
  await submitOperations(
    client,
    signer,
    [Operation.changeTrust({ asset: usdcAsset(client) })],
    "Adding the USDC trustline",
  );
}

/** Buys exactly `amount` stroops of USDC with the wallet's XLM on Stellar's built-in exchange, adding the trustline in the
same transaction when it is missing. The price may rise up to 5% above the quote before the purchase fails. It never takes
more than `maxXlm` stroops of XLM, whatever the server quotes. */
export async function buyUsdc(
  client: SealaryClient,
  signer: Signer,
  amount: bigint,
  maxXlm: bigint,
): Promise<void> {
  const usdc = usdcAsset(client);
  const destAmount = decimalAmount(amount);
  const [wallet, quotes] = await Promise.all([
    walletBalances(client, signer.publicKey),
    client.horizon.strictReceivePaths([Asset.native()], usdc, destAmount).call(),
  ]);
  const [best] = quotes.records
    .map((quote) => ({ ...quote, cost: toStroops(quote.source_amount) }))
    .sort((a, b) => Number(a.cost - b.cost));
  if (!best)
    throw new Error(
      "Nobody is selling this much USDC for XLM right now. Get test USDC from faucet.circle.com instead.",
    );
  const sendMax = (best.cost * 105n) / 100n;
  if (sendMax > maxXlm)
    throw new Error(
      `This much USDC costs up to ${decimalAmount(sendMax)} XLM right now, which is more than the limit of ${decimalAmount(maxXlm)} XLM.`,
    );
  if (sendMax > wallet.xlm) {
    throw new Error(
      `This much USDC costs up to ${decimalAmount(sendMax)} XLM, and the wallet has ${decimalAmount(wallet.xlm)} XLM.`,
    );
  }
  const purchase = Operation.pathPaymentStrictReceive({
    sendAsset: Asset.native(),
    sendMax: decimalAmount(sendMax),
    destination: signer.publicKey,
    destAsset: usdc,
    destAmount,
    path: best.path.map((hop) =>
      hop.asset_type === "native" ? Asset.native() : new Asset(hop.asset_code, hop.asset_issuer),
    ),
  });
  const operations = wallet.hasTrustline
    ? [purchase]
    : [Operation.changeTrust({ asset: usdc }), purchase];
  await submitOperations(client, signer, operations, "Buying USDC");
}
