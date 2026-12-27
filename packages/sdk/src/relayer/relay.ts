import { Address, nativeToScVal, type xdr } from "@stellar/stellar-sdk";
import {
  fpAdd,
  type CircuitProver,
  type Opening,
  type StateEngine,
} from "stellar-confidential-token-sdk";
import { z } from "zod";

import { newAccount, transferData, withdrawData } from "../account/account";
import { signedCalls, type AccountCall } from "../account/contract-account";
import { feeWallet } from "../account/fee-wallet";
import type { AccountSecrets } from "../account/keys";
import type { SignedPaymentCode } from "../account/payment-code";
import { base64, concatBytes } from "../crypto/encryption";
import { claimCall } from "../salaries/claim";
import type { WaitingKey } from "../salaries/waiting-key";
import type { SealaryClient } from "../stellar/network";
import { assertCanReceive } from "../stellar/public-assets";
import { signedCall, type Actor } from "../stellar/tx";
import { askRelayer } from "./relayer-request";

/** The relayer sends what a Sealary account signed and pays the network fee, so the account needs no XLM. It can only send
the calls as they were signed, or not at all. Joining, creating an account for a salary and adding a salary are free, and
each salary brings some free transactions. After those the account pays in USDC within the same transaction. */

/** How many free transactions each salary brings that the relayer adds to an account. */
export const FREE_PER_SALARY = 5;

/** The lowest fee for one relayed transaction, in stroops: 0.2 USDC. */
export const RELAY_FEE = 2_000_000n;

/** Sealary's share of a relayed unshielding, in hundredths of a percent. */
const UNSHIELD_FEE_BPS = 25n;

/** The relayer's fee for unshielding `amount` stroops: 0.25%, and at least {@link RELAY_FEE}. */
export function relayedUnshieldFee(amount: bigint): bigint {
  const share = (amount * UNSHIELD_FEE_BPS) / 10_000n;
  return share > RELAY_FEE ? share : RELAY_FEE;
}

/** The relayer answers once the transaction is in a ledger or can no longer get into one. */
const ANSWER_TIMEOUT_MS = 240_000;

const addr = (a: string): xdr.ScVal => new Address(a).toScVal();
const i128 = (v: bigint): xdr.ScVal => nativeToScVal(v, { type: "i128" });

/** Where the relayer is, and the Sealary account that uses it. */
export type RelayedAccount = {
  client: SealaryClient;
  relayerUrl: string;
  actor: Actor;
  secrets: AccountSecrets;
  engine: StateEngine;
};

/** How many transactions the relayer still sends for `account` without a fee. */
export async function freeTransactions(relayerUrl: string, account: string): Promise<number> {
  const answer = z.object({ freeTransactions: z.number().int().nonnegative() });
  return (await askRelayer(relayerUrl, `/accounts/${account}`, answer)).freeTransactions;
}

/** Hands `operation` to the relayer and waits until it is in a ledger. `claim` is what allows it to create an account. */
async function handOver(
  client: SealaryClient,
  relayerUrl: string,
  operation: xdr.Operation,
  { claim, unanswered }: { claim?: xdr.ScVal; unanswered?: string } = {},
): Promise<void> {
  const { hash } = await askRelayer(relayerUrl, "/relay", z.object({ hash: z.string() }), {
    body: { operation: operation.toXdr("base64"), claim: claim?.toXdr("base64") },
    timeoutMs: ANSWER_TIMEOUT_MS,
    unanswered,
  });
  client.onSend?.(hash);
}

/** Publishes a payment code on the token, for free. The wallet only signed the code, so it sends nothing itself. */
export const relayJoin = (relayerUrl: string, code: SignedPaymentCode): Promise<unknown> =>
  askRelayer(relayerUrl, "/join", z.object({}), {
    body: code,
    timeoutMs: ANSWER_TIMEOUT_MS,
  });

/** The most reading keys that one transaction passes on; must equal `MAX_KEYS` in `contracts/token`. */
export const KEYS_PER_TRANSACTION = 50;

/** Hands sealed reading keys to the relayer, for free. It publishes them on the token within its next rounds, which go out
all the time and look the same with or without them, so nothing tells when a company passed keys on, or how many. */
export async function relayReadingKeys(relayerUrl: string, sealed: Uint8Array[]): Promise<void> {
  for (let from = 0; from < sealed.length; from += KEYS_PER_TRANSACTION) {
    const group = concatBytes(...sealed.slice(from, from + KEYS_PER_TRANSACTION));
    await askRelayer(relayerUrl, "/reading-keys", z.object({}), {
      body: { sealed: base64(group) },
    });
  }
}

/** The most waiting keys that the relayer takes in one request. */
export const WAITING_KEYS_PER_REQUEST = 50;

/** Leaves a key for each person who did not join yet with the relayer. It passes each on once its owner joins, so the company
does not have to come back for that. */
export async function leaveWaitingKeys(relayerUrl: string, keys: WaitingKey[]): Promise<void> {
  for (let from = 0; from < keys.length; from += WAITING_KEYS_PER_REQUEST) {
    const group = keys.slice(from, from + WAITING_KEYS_PER_REQUEST);
    await askRelayer(relayerUrl, "/waiting-keys", z.object({}), { body: { keys: group } });
  }
}

/** Creates the Sealary account of `secrets` for free, because `claim` brings a salary to it. The wallet that `secrets` come
from sends nothing and appears nowhere, so nothing on chain connects the two. Does nothing when the account exists. */
export async function relayNewAccount(
  client: SealaryClient,
  relayerUrl: string,
  secrets: AccountSecrets,
  claim: xdr.ScVal,
  registerProver: CircuitProver,
): Promise<void> {
  const payer = feeWallet(secrets).publicKey();
  const account = await newAccount(client, secrets, registerProver, payer);
  if (!account) return;
  const { contract, method, args } = account.creation;
  const label = "Creating the Sealary account";
  const operation = await signedCall(client, account.creator, contract, method, args, label);
  await handOver(client, relayerUrl, operation, { claim });
}

async function relay(
  { client, relayerUrl, actor }: Pick<RelayedAccount, "client" | "relayerUrl" | "actor">,
  calls: AccountCall[],
  label: string,
): Promise<void> {
  const operation = await signedCalls(client, actor, calls, label);
  await handOver(client, relayerUrl, operation, {
    unanswered: "Look at your history before you try again, because it may have gone through.",
  });
}

const mergeCall = ({ client, actor }: Pick<RelayedAccount, "client" | "actor">): AccountCall => ({
  contract: client.deployment.token,
  method: "merge",
  args: [addr(actor.account)],
});

/** Adds the salary of `claim` to the spendable balance, for free. The account has to exist. */
export async function relaySalary(
  account: Pick<RelayedAccount, "client" | "relayerUrl" | "actor">,
  claim: xdr.ScVal,
): Promise<void> {
  const { client, actor } = account;
  const calls = [claimCall(client, actor.account, claim), mergeCall(account)];
  await relay(account, calls, "Adding your salary");
}

/** The balance to prove from so that `needed` can leave it. Funds that arrived and are not merged yet are added only when
the spendable ones do not cover it: then `calls` holds the merge that has to come first. */
async function openingFor(
  account: RelayedAccount,
  needed: bigint,
): Promise<{ opening: Opening; calls: AccountCall[] }> {
  const { spendable, receiving } = await account.engine.sync();
  if (spendable.v >= needed) return { opening: spendable, calls: [] };
  const opening = { v: spendable.v + receiving.v, r: fpAdd(spendable.r, receiving.r) };
  if (opening.v < needed) throw new Error("Your private balance does not cover this and the fee.");
  return { opening, calls: [mergeCall(account)] };
}

const payUsdc = ({ client, actor }: RelayedAccount, to: string, amount: bigint): AccountCall => ({
  contract: client.deployment.underlying,
  method: "transfer",
  args: [addr(actor.account), addr(to), i128(amount)],
});

/** Pays the relayer's `fee` in public USDC. A free transaction pays 0, because `RelayedActivity` finds the public USDC that
the relayer moved by these payments. */
const feeCall = (account: RelayedAccount, fee: bigint): AccountCall =>
  payUsdc(account, account.client.deployment.treasury, fee);

/** Sends `amount` privately to another registered account. {@link RELAY_FEE} comes out of the private balance too, unless
the transaction `isFree`. */
export async function relayTransfer(
  account: RelayedAccount,
  to: string,
  amount: bigint,
  isFree: boolean,
  prover: CircuitProver,
): Promise<void> {
  const { client, actor, secrets } = account;
  const fee = isFree ? 0n : RELAY_FEE;
  const { opening, calls } = await openingFor(account, amount + fee);
  const left = { v: opening.v - fee, r: opening.r };
  const data = await transferData(client, secrets, left, to, amount, prover);
  const people = [addr(actor.account), addr(to)];
  const send = isFree
    ? { method: "confidential_transfer", args: [...people, data] }
    : { method: "transfer_with_fee", args: [...people, i128(fee), data] };
  const { token } = client.deployment;
  await relay(account, [...calls, { contract: token, ...send }], "Sending privately");
}

/** Turns `amount` of the private balance into public USDC that stays in the account, less {@link relayedUnshieldFee} unless
the transaction `isFree`. */
export async function relayUnshield(
  account: RelayedAccount,
  amount: bigint,
  isFree: boolean,
  prover: CircuitProver,
): Promise<void> {
  const { client, actor, secrets } = account;
  const fee = isFree ? 0n : relayedUnshieldFee(amount);
  if (amount <= fee) throw new Error("This amount does not cover the relayer's fee.");
  const { opening, calls } = await openingFor(account, amount);
  const data = await withdrawData(client, secrets, opening, amount, prover);
  const me = addr(actor.account);
  const unshield = {
    contract: client.deployment.token,
    method: "withdraw",
    args: [me, me, i128(amount), data],
  };
  await relay(account, [...calls, unshield, feeCall(account, fee)], "Unshielding");
}

/** Sends `amount` of the account's public USDC to any address that can hold it, and {@link RELAY_FEE} to Sealary unless the
transaction `isFree`. */
export async function relayUsdc(
  account: RelayedAccount,
  to: string,
  amount: bigint,
  isFree: boolean,
): Promise<void> {
  await assertCanReceive(account.client, "USDC", to, amount);
  const fee = feeCall(account, isFree ? 0n : RELAY_FEE);
  await relay(account, [payUsdc(account, to, amount), fee], "Sending USDC");
}
