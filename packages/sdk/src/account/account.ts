import { Address, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import {
  buildRegisterWitness,
  buildTransferWitness,
  buildWithdrawWitness,
  encodeRegisterData,
  encodeTransferData,
  encodeWithdrawData,
  type ChainClient,
  type CircuitProver,
  type KeyPair,
  type Opening,
  type Signer,
  type StateEngine,
} from "stellar-confidential-token-sdk";

import { contractExists, refuseSpenders } from "../stellar/deploy";
import type { Deployment, SealaryClient } from "../stellar/network";
import { assertCanReceive } from "../stellar/public-assets";
import { invokeAs, type Actor, type Payer } from "../stellar/tx";
import { auditorKeyBytes, auditorOwner, ownAuditor } from "./auditor";
import { AccountClient, accountAuth, accountCreation, type AccountCall } from "./contract-account";
import { auditorSecret, type AccountSecrets } from "./keys";

const addr = (a: string): xdr.ScVal => new Address(a).toScVal();
const i128 = (v: bigint): xdr.ScVal => nativeToScVal(v, { type: "i128" });

/** The spendable opening to prove from. Syncs first, because one read before a merge does not match the chain. */
export async function spendableForProof(engine: StateEngine): Promise<Opening> {
  await engine.sync();
  return engine.spendableForProof();
}

/** Acts as the wallet itself: it authorizes as the transaction source, so it never signs entries of its own. */
export const walletActor = (signer: Signer): Actor => ({
  signer,
  account: signer.publicKey,
  auth: () => {
    throw new Error("A wallet signs as the transaction source.");
  },
});

/** Acts as `secrets`' private account, which signs with ML-DSA too while it requires that. */
export async function actorFor(
  client: ChainClient,
  signer: Signer,
  secrets: AccountSecrets,
): Promise<Actor> {
  const isPostQuantum = await new AccountClient(client, secrets.address).isPostQuantum();
  return { signer, account: secrets.address, auth: accountAuth(secrets.signing, isPostQuantum) };
}

/** The token's register proof for `address` holding `keys`, encoded as the `register` call takes it. */
export async function registerData(
  keys: KeyPair,
  address: string,
  registerProver: CircuitProver,
): Promise<xdr.ScVal> {
  const w = buildRegisterWitness(keys, address);
  const { proof } = await registerProver.prove(w.inputs);
  return encodeRegisterData(w, proof);
}

/** Very few of the 4 billion ids are taken, so one of these is practically always free. */
const AUDITOR_ID_ATTEMPTS = 16;

/** A random auditor id that nobody holds. An id belongs to whoever claims it first, so one that follows from the wallet could
be taken away each time the account is created. */
async function freeAuditorId(client: SealaryClient): Promise<number> {
  for (const auditorId of crypto.getRandomValues(new Uint32Array(AUDITOR_ID_ATTEMPTS)))
    if ((await auditorOwner(client, auditorId)) === null) return auditorId;
  throw new Error("No free auditor id was found for this account.");
}

/** The call that creates the Sealary account of `secrets` and sets it up on the token, and who has to sign it. `feeWallet`
pays the account's network fees later. `null` when the account exists already. */
export async function newAccount(
  client: SealaryClient,
  secrets: AccountSecrets,
  registerProver: CircuitProver,
  feeWallet: string,
): Promise<{ creator: Pick<Actor, "account" | "auth">; creation: AccountCall } | null> {
  if (await contractExists(client, secrets.address)) return null;
  const creation = accountCreation(client, secrets.signing, {
    auditorId: await freeAuditorId(client),
    auditorKey: auditorKeyBytes(auditorSecret(secrets.root, 0)),
    registerData: await registerData(secrets.keys, secrets.address, registerProver),
    feeWallet,
  });
  return {
    creator: { account: secrets.address, auth: accountAuth(secrets.signing, true) },
    creation,
  };
}

/** Creates the Sealary account of `secrets`, paid by `signer`, which becomes its fee wallet. Does nothing when the account
exists, so an interrupted setup can be run again. */
export async function setUpAccount(
  client: SealaryClient,
  signer: Payer,
  secrets: AccountSecrets,
  registerProver: CircuitProver,
): Promise<void> {
  const account = await newAccount(client, secrets, registerProver, signer.publicKey);
  if (!account) return;
  const { contract, method, args } = account.creation;
  const creator = { ...account.creator, signer };
  await invokeAs(client, creator, contract, method, args, "Creating the Sealary account");
}

/** How much lower the next deposit fees of `account` are, in stroops, because of the salaries it paid. */
export const feeCredit = async (client: ChainClient, account: string): Promise<bigint> =>
  scValToNative(
    await client.simulate(client.cfg.contracts.token, "fee_credit", [addr(account)]),
  ) as bigint;

/** 100%, in hundredths of a percent. */
const ALL_BPS = 10_000n;

/** What the token keeps of a deposit of `amount` stroops into an account that has `credit`, its {@link feeCredit}. */
export function depositFee({ depositFeeBps }: Deployment, amount: bigint, credit: bigint): bigint {
  const share = (amount * BigInt(depositFeeBps)) / ALL_BPS;
  return share > credit ? share - credit : 0n;
}

/** The smallest deposit that leaves `wanted` stroops in the account after its {@link depositFee}, which rounds down. */
export function depositFor({ depositFeeBps }: Deployment, wanted: bigint, credit: bigint): bigint {
  const kept = ALL_BPS - BigInt(depositFeeBps);
  const withFee = ((wanted - credit - 1n) * ALL_BPS) / kept + 1n;
  /** With enough credit there is no fee. */
  return withFee > wanted ? withFee : wanted;
}

/** Moves `amount` of the wallet's public USDC into the private balance of `account`, which gets it less the
{@link depositFee}; the wallet signs and pays. */
export async function deposit(
  client: ChainClient,
  wallet: Signer,
  account: string,
  amount: bigint,
): Promise<void> {
  const args = [addr(wallet.publicKey), addr(account), i128(amount)];
  await invokeAs(
    client,
    walletActor(wallet),
    client.cfg.contracts.token,
    "deposit",
    args,
    "Adding USDC",
  );
}

/** Folds received funds into the spendable balance. */
export async function merge(client: ChainClient, actor: Actor): Promise<void> {
  await invokeAs(
    client,
    actor,
    client.cfg.contracts.token,
    "merge",
    [addr(actor.account)],
    "Merging received funds",
  );
}

/** The proof that takes `amount` out of the balance that `opening` opens, as the token's `withdraw` takes it. */
export async function withdrawData(
  client: ChainClient,
  secrets: AccountSecrets,
  { v, r }: Opening,
  amount: bigint,
  prover: CircuitProver,
): Promise<xdr.ScVal> {
  if (amount > v) throw new Error("This is more than your private balance.");
  const { key: kAudS } = await ownAuditor(client, secrets);
  const w = buildWithdrawWitness({ keys: secrets.keys, v, r, amount, kAudS });
  const { proof } = await prover.prove(w.inputs);
  return encodeWithdrawData(w, proof);
}

/** The proof that sends `amount` of the balance that `opening` opens to `to`, as the token's transfers take it. */
export async function transferData(
  client: SealaryClient,
  secrets: AccountSecrets,
  { v, r }: Opening,
  to: string,
  amount: bigint,
  prover: CircuitProver,
): Promise<xdr.ScVal> {
  await refuseSpenders(client, [to]);
  const recipient = await client.confidentialBalance(to);
  if (!recipient) throw new Error("This address has not set up a private account yet.");
  if (amount > v) throw new Error("This is more than your private balance.");
  const w = buildTransferWitness({
    keys: secrets.keys,
    v,
    r,
    amount,
    pvkB: recipient.viewingPublicKey,
    kAudR: await client.auditorKey(recipient.auditorId),
    kAudS: (await ownAuditor(client, secrets)).key,
  });
  const { proof } = await prover.prove(w.inputs);
  return encodeTransferData(w, proof);
}

/** Moves `amount` of the private balance out as public USDC to `to`, which can be any address that holds USDC. */
export async function withdraw(
  client: SealaryClient,
  actor: Actor,
  engine: StateEngine,
  secrets: AccountSecrets,
  to: string,
  amount: bigint,
  prover: CircuitProver,
): Promise<void> {
  await assertCanReceive(client, "USDC", to, amount);
  const data = await withdrawData(client, secrets, await spendableForProof(engine), amount, prover);
  await invokeAs(
    client,
    actor,
    client.cfg.contracts.token,
    "withdraw",
    [addr(actor.account), addr(to), i128(amount), data],
    "Cashing out",
  );
}

/** Sends `amount` privately to another registered account. */
export async function transfer(
  client: SealaryClient,
  actor: Actor,
  engine: StateEngine,
  secrets: AccountSecrets,
  to: string,
  amount: bigint,
  prover: CircuitProver,
): Promise<void> {
  const opening = await spendableForProof(engine);
  const data = await transferData(client, secrets, opening, to, amount, prover);
  await invokeAs(
    client,
    actor,
    client.cfg.contracts.token,
    "confidential_transfer",
    [addr(actor.account), addr(to), data],
    "Sending privately",
  );
}
