import { Asset, Keypair, Operation, type Transaction } from "@stellar/stellar-sdk";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { keypairSigner, type ChainClient, type Signer } from "stellar-confidential-token-sdk";

import { plainStroops } from "../agents/amounts";
import { utf8 } from "../crypto/encryption";
import type { SealaryClient } from "../stellar/network";
import { submitOperations, type Actor } from "../stellar/tx";
import { decimalAmount, toStroops, walletBalances } from "../stellar/usdc";
import { walletActor } from "./account";
import type { AccountSecrets } from "./keys";

const FEE_WALLET_DOMAIN = "sealary/fee-wallet/v1";
/** One XLM, in stroops. */
const ONE_XLM = 10_000_000n;
/** Budget for a transaction without its salaries. On testnet most reserved under 0.1 XLM, and opening a run 0.2 XLM for one
person. The exact fee is checked again before each transaction is signed. */
const PER_TRANSACTION = 5_000_000n;
/** Budget for each salary of a run. On testnet, opening a run for 25 people and paying them reserved 0.04 XLM for each. */
const PER_SALARY = 500_000n;
/** XLM that stays in a fee wallet: its minimum balance (two base reserves) and a margin. */
export const FEE_RESERVE = 2n * ONE_XLM;
/** A top-up brings the wallet to at least this much spendable XLM, so most later actions need no further top-up. */
const BUFFER = 8n * ONE_XLM;

/** The Stellar account, derived from the account root, that pays the Sealary account's network fees, so its actions need
no wallet approval. It holds XLM only: moving cUSDC still needs the account's own Ed25519 and ML-DSA signatures. */
export function feeWallet(secrets: AccountSecrets): Keypair {
  const { accountRoot, address } = secrets;
  return Keypair.fromRawEd25519Seed(
    hkdf(sha512, accountRoot, utf8(FEE_WALLET_DOMAIN), utf8(address), 32),
  );
}

/** `actor` with the fee wallet paying and signing the transaction; the account still authorizes with its own keys. A wallet
that cannot pay for a transaction, or does not exist yet, first gets XLM from `funder`, as in {@link topUpFeeWallet}.
Anyone can then see that `funder` pays for the account, so without one the transaction fails instead. */
export function withFeeWallet(
  client: SealaryClient,
  actor: Actor,
  wallet: Keypair,
  funder: Signer | null,
): Actor {
  return {
    ...actor,
    signer: {
      ...keypairSigner(wallet.secret(), client.cfg.networkPassphrase),
      cover: async (tx) => {
        const cost = xlmCost(tx);
        if ((await walletBalances(client, wallet.publicKey())).xlm >= cost + FEE_RESERVE)
          return false;
        if (!funder)
          throw new Error("There is not enough gas for this. Add some gas first, then try again.");
        return topUpFeeWallet(client, funder, wallet.publicKey(), cost + PER_TRANSACTION);
      },
    },
  };
}

/** XLM, in stroops, that `tx` can take from the wallet that sends it: the highest fee, payments and new accounts. */
function xlmCost(tx: Transaction): bigint {
  let cost = BigInt(tx.fee);
  for (const operation of tx.operations) {
    if (operation.type === "createAccount") cost += toStroops(operation.startingBalance);
    else if (operation.type === "payment" && operation.asset.isNative())
      cost += toStroops(operation.amount);
  }
  return cost;
}

/** Acts as the fee wallet itself, to send on the XLM it holds. */
export const feeWalletActor = (client: ChainClient, secrets: AccountSecrets): Actor =>
  walletActor(keypairSigner(feeWallet(secrets).secret(), client.cfg.networkPassphrase));

/** The part of a fee wallet's `balance` that can be taken out of it, in stroops. */
export const spareFees = (balance: bigint): bigint =>
  balance > FEE_RESERVE ? balance - FEE_RESERVE : 0n;

/** XLM, in stroops, that `transactions` that pay `salaries` in total need for network fees. */
export const feeBudget = (transactions: number, salaries = 0): bigint =>
  BigInt(transactions) * PER_TRANSACTION + BigInt(salaries) * PER_SALARY;

/** Makes sure the fee wallet at `address` holds `budget` plus its reserve, and returns whether `funder` had to approve
sending it XLM, which can also create the wallet. Throws before asking when `funder` cannot spare that much. */
export async function topUpFeeWallet(
  client: SealaryClient,
  funder: Signer,
  address: string,
  budget: bigint,
): Promise<boolean> {
  const { isFunded, xlm: balance } = await walletBalances(client, address);
  if (balance >= budget + FEE_RESERVE) return false;
  const missing = (budget > BUFFER ? budget : BUFFER) + FEE_RESERVE - balance;
  const { spareXlm } = await walletBalances(client, funder.publicKey);
  if (spareXlm < missing)
    throw new Error(
      `This needs ${plainStroops(missing)} XLM for network fees, and your wallet can spare only ${plainStroops(spareXlm)} XLM. Add XLM to your wallet, then try again.`,
    );
  const amount = decimalAmount(missing);
  const operation = isFunded
    ? Operation.payment({ destination: address, asset: Asset.native(), amount })
    : Operation.createAccount({ destination: address, startingBalance: amount });
  await submitOperations(client, funder, [operation], "Adding XLM for network fees");
  return true;
}
