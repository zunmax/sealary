import {
  Account,
  Address,
  Keypair,
  Operation,
  TransactionBuilder,
  buildAuthorizationEntryPreimage,
  hash,
  rpc,
  xdr,
  type FeeBumpTransaction,
  type Transaction,
} from "@stellar/stellar-sdk";
import type { ChainClient, Signer } from "stellar-confidential-token-sdk";

import { toHex } from "../crypto/encryption";
import type { SealaryClient } from "./network";

const SOROBAN_OPS = new Set(["invokeHostFunction", "extendFootprintTtl", "restoreFootprint"]);

/** How long the network can still take a transaction after it was built. */
const TRANSACTION_SECONDS = 180;

/** How many ledgers a signed authorization stays usable. At 5 to 6 seconds each, it ends before its transaction does, so
nobody can still use it once the app says that nothing changed. */
const AUTH_VALID_LEDGERS = 30;

/** The most that each operation offers to get into a busy ledger, in stroops (0.001 XLM). The network takes only what
the ledger asks for, which is usually 100. */
const INCLUSION_FEE = "10000";

/** Polls, about a second apart, before a transaction that is not in a ledger yet is sent again. */
const POLLS_PER_SEND = 12;
/** The pause after a poll that failed. */
const POLL_AGAIN_MS = 1_000;

/** Signs the 32-byte payload of a Soroban authorization entry and returns the account's signature value. */
export type AccountAuth = (payload: Uint8Array) => xdr.ScVal;

/** Signs transactions and pays for them. `cover` gets each one before it is signed, and returns true when it first sent
others to be able to afford it. It must do so when the payer does not exist yet. */
export type Payer = Signer & { cover?: (tx: Transaction) => Promise<boolean> };

/** Who acts on chain: the wallet pays the fee and signs the transaction, and `account` is the contract account it
controls, which signs its own authorization entries with `auth`. */
export type Actor = { signer: Payer; account: string; auth: AccountAuth };

/** A transaction that succeeded, by its hash in hex, with the result of its last operation, if any. */
export type Submitted = { hash: string; returnValue?: xdr.ScVal };

/** A contract's struct, which is a map with its keys in alphabetical order. */
export const contractStruct = (fields: Record<string, xdr.ScVal>): xdr.ScVal =>
  xdr.ScVal.scvMap(
    Object.entries(fields)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val })),
  );

/** The result value of a transaction whose last operation always has one. */
export function returned({ hash, returnValue }: Submitted): xdr.ScVal {
  if (!returnValue) throw new Error(`Stellar sent no result for transaction ${hash}.`);
  return returnValue;
}

/** `footprint` is for operations whose entries simulation cannot find, such as extending TTLs. */
type TransactionOptions = { footprint?: xdr.SorobanTransactionData };

/** Prepares, signs and sends a transaction of `operations` from `payer`, and waits until it has succeeded. */
export function submitOperations(
  client: ChainClient,
  payer: Payer,
  operations: xdr.Operation[],
  label: string,
  { footprint }: TransactionOptions = {},
): Promise<Submitted> {
  return submit(client, payer, label, async () => {
    const source = new Account(payer.publicKey, await sequenceOf(client, payer));
    const builder = new TransactionBuilder(source, {
      fee: INCLUSION_FEE,
      networkPassphrase: client.cfg.networkPassphrase,
    });
    for (const op of operations) builder.addOperation(op);
    if (footprint) builder.setSorobanData(footprint);
    const tx = builder.setTimeout(TRANSACTION_SECONDS).build();
    /** Only Soroban operations are simulated for footprint and fees; RPC rejects simulating classic ones. */
    if (!operations.some((op) => SOROBAN_OPS.has(op.body.type))) return tx;
    const sim = await simulate(client, tx, label);
    assertOwnCall(tx, sim.result?.auth ?? []);
    return rpc.assembleTransaction(tx, sim).build();
  });
}

/** `spareInstructions` is for calls that can need more CPU instructions than their simulation, because of what others do in
between. The fee covers them too. */
type CallOptions = { spareInstructions?: number };

/** Calls `method` on `contract` as `actor`. Authorization entries of the actor's contract account are signed with its
keys, then the transaction is simulated again so the fee covers the signature checks, and the wallet signs and pays. */
export const invokeAs = (
  client: ChainClient,
  actor: Actor,
  contract: string,
  method: string,
  args: xdr.ScVal[],
  label: string,
  options?: CallOptions,
): Promise<Submitted> =>
  submit(client, actor.signer, label, () =>
    composeCall(client, actor, contract, method, args, label, options),
  );

/** The same call for a relayer to send with {@link submitOperations}: signed by the actor's contract account, and by nobody
as the sender. Its signature works once, and only for a few minutes. */
export async function signedCall(
  client: SealaryClient,
  actor: Pick<Actor, "account" | "auth">,
  contract: string,
  method: string,
  args: xdr.ScVal[],
  label: string,
): Promise<xdr.Operation> {
  const { networkPassphrase } = client.cfg;
  const operation = (auth: xdr.SorobanAuthorizationEntry[]) =>
    Operation.invokeContractFunction({ contract, function: method, args, auth });
  const { entries, latestLedger } = await simulateOperation(client, operation([]), label);
  const validUntil = latestLedger + AUTH_VALID_LEDGERS;
  return operation(entries.map((entry) => signEntry(entry, actor, validUntil, networkPassphrase)));
}

/** Fails when `operation` would. `entries` are the authorizations that it still needs. */
export async function simulateOperation(
  client: SealaryClient,
  operation: xdr.Operation,
  label: string,
): Promise<{ entries: xdr.SorobanAuthorizationEntry[]; latestLedger: number }> {
  /** Simulating needs a sender, but reads neither its sequence number nor its balance. */
  const tx = new TransactionBuilder(new Account(client.deployment.treasury, "0"), {
    fee: INCLUSION_FEE,
    networkPassphrase: client.cfg.networkPassphrase,
  })
    .addOperation(operation)
    .setTimeout(TRANSACTION_SECONDS)
    .build();
  const { result, latestLedger } = await simulate(client, tx, label);
  const entries = result?.auth ?? [];
  assertOwnCall(tx, entries);
  return { entries, latestLedger };
}

/** The sequence number of `payer`. One that has `cover` need not exist yet: its transaction is then built only to learn
what it costs, and once more after `cover` created the payer. */
async function sequenceOf(client: ChainClient, { publicKey, cover }: Payer): Promise<string> {
  const accountId = Keypair.fromPublicKey(publicKey).xdrAccountId();
  const { entries } = await client.server.getLedgerEntries(
    xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })),
  );
  const found = entries[0]?.val;
  if (found?.type === "account") return found.account.seqNum.toString();
  if (!cover)
    throw new Error(`${publicKey} does not exist on Stellar yet. Send it some XLM first.`);
  return "0";
}

/** Signs and sends what `compose` builds. Covering its cost can use up the payer's sequence number and take as long as
its owner needs to approve, so the transaction is then built again. */
async function submit(
  client: ChainClient,
  payer: Payer,
  label: string,
  compose: () => Promise<Transaction>,
): Promise<Submitted> {
  let tx = await compose();
  if (await payer.cover?.(tx)) tx = await compose();
  return send(client, payer, tx, label);
}

async function composeCall(
  client: ChainClient,
  actor: Actor,
  contract: string,
  method: string,
  args: xdr.ScVal[],
  label: string,
  options?: CallOptions,
): Promise<Transaction> {
  let sequence = await sequenceOf(client, actor.signer);
  /** Each build bumps the source's sequence, so every attempt starts from a fresh copy. */
  const build = (auth: xdr.SorobanAuthorizationEntry[]): Transaction =>
    new TransactionBuilder(new Account(actor.signer.publicKey, sequence), {
      fee: INCLUSION_FEE,
      networkPassphrase: client.cfg.networkPassphrase,
    })
      .addOperation(Operation.invokeContractFunction({ contract, function: method, args, auth }))
      .setTimeout(TRANSACTION_SECONDS)
      .build();

  let tx = build([]);
  let sim = await simulate(client, tx, label, options);
  /** A call restores the archived entries it touches by itself; the network asks for a separate restore only when that
  would exceed a transaction's limits. */
  if (rpc.Api.isSimulationRestore(sim)) {
    const restore = sim.restorePreamble.transactionData.build();
    await submitOperations(
      client,
      actor.signer,
      [Operation.restoreFootprint({})],
      "Restoring archived data",
      { footprint: restore },
    );
    sequence = await sequenceOf(client, actor.signer);
    tx = build([]);
    sim = await simulate(client, tx, label, options);
  }
  const entries = sim.result?.auth ?? [];
  assertOwnCall(tx, entries);
  if (entries.some((entry) => entry.credentials.type !== "sorobanCredentialsSourceAccount")) {
    const validUntil = sim.latestLedger + AUTH_VALID_LEDGERS;
    tx = build(
      entries.map((entry) => signEntry(entry, actor, validUntil, client.cfg.networkPassphrase)),
    );
    sim = await simulate(client, tx, label, options);
  }
  if (rpc.Api.isSimulationRestore(sim))
    throw new Error(`${label} still needs archived data restored. Try again.`);
  return rpc.assembleTransaction(tx, sim).build();
}

async function simulate(
  client: ChainClient,
  tx: Transaction,
  label: string,
  { spareInstructions }: CallOptions = {},
): Promise<rpc.Api.SimulateTransactionSuccessResponse> {
  const spare = spareInstructions ? { cpuInstructions: spareInstructions } : undefined;
  const sim = await client.server.simulateTransaction(tx, spare);
  if (rpc.Api.isSimulationError(sim))
    throw new SimulationError(`${label} failed: ${sim.error}`, failedContract(sim));
  return sim;
}

/** A call that would fail. `contract` raised the error, and its codes mean something else in other contracts. */
export class SimulationError extends Error {
  override readonly name = "SimulationError";
  constructor(
    message: string,
    readonly contract: string | null,
  ) {
    super(message);
  }
}

/** What is known about a transaction that did not succeed. `refused`: the network did not take it, so it cost nothing.
`failed`: it is in a ledger, which took its network fee and changed nothing else. `unknown`: it may have gone through. */
export type TransactionStatus = "refused" | "failed" | "unknown";

/** A transaction that was signed and sent, and did not succeed as far as anyone could tell. */
export class TransactionError extends Error {
  override readonly name = "TransactionError";
  constructor(
    message: string,
    readonly status: TransactionStatus,
    /** The hash in hex. */
    readonly hash: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** The first error at the end names the contract that failed. Those after it come from the contracts that called it, and those
before another call or return were caught by the caller. */
export function failedContract({
  events,
}: Pick<rpc.Api.SimulateTransactionErrorResponse, "events">): string | null {
  const kinds = events.map(({ event }) => {
    const topic = event.body.v0.topics[0];
    return topic?.type === "scvSymbol" ? String(topic.value) : "";
  });
  const lastStep = kinds.map((kind) => kind === "error" || kind === "log").lastIndexOf(false);
  const failed = events[kinds.indexOf("error", lastStep + 1)];
  const id = failed?.event.contractId;
  return id ? Address.fromScAddress(xdr.ScAddress.scAddressTypeContract(id)).toString() : null;
}

/** The authorization a signer gives by making the call `func` itself; `null` for uploads, which need none. */
function ownAuthorization(func: xdr.HostFunction): xdr.SorobanAuthorizedFunction | null {
  switch (func.type) {
    case "hostFunctionTypeInvokeContract":
      return xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        func.invokeContract,
      );
    case "hostFunctionTypeCreateContractV2":
      return xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(
        func.createContractV2,
      );
    default:
      return null;
  }
}

/** Fails unless `entries` hold at most one authorization, for exactly the call in `tx`. They come from the RPC's simulation.
Signing one for any other call would let the RPC make that call, and signing a second one would let it repeat this one. */
function assertOwnCall(tx: Transaction, entries: xdr.SorobanAuthorizationEntry[]): void {
  const [op] = tx.operations;
  const own =
    op?.type === "invokeHostFunction" ? ownAuthorization(op.func)?.toXdr("base64") : undefined;
  if (
    entries.length > 1 ||
    entries.some((entry) => entry.rootInvocation.function.toXdr("base64") !== own)
  ) {
    throw new Error(
      "The network asked to authorize something other than this action, so nothing was signed.",
    );
  }
}

/** Signs `entry` as the actor's account. What it signs names that account too (CAP-71). The sender's own entries stay as
they are, since signing the transaction covers them. */
function signEntry(
  entry: xdr.SorobanAuthorizationEntry,
  actor: Pick<Actor, "account" | "auth">,
  validUntil: number,
  networkPassphrase: string,
): xdr.SorobanAuthorizationEntry {
  const { credentials, rootInvocation } = entry;
  if (credentials.type === "sorobanCredentialsSourceAccount") return entry;
  if (credentials.type !== "sorobanCredentialsAddressV2") {
    throw new Error(
      "The network asked for a kind of signature that Sealary does not give, so nothing was signed.",
    );
  }
  const { address, nonce } = credentials.addressV2;
  const who = Address.fromScAddress(address).toString();
  if (who !== actor.account) throw new Error(`This action also needs a signature from ${who}.`);
  const preimage = buildAuthorizationEntryPreimage(entry, validUntil, networkPassphrase);
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
      new xdr.SorobanAddressCredentials({
        address,
        nonce,
        signatureExpirationLedger: validUntil,
        signature: actor.auth(hash(preimage.toXdr())),
      }),
    ),
    rootInvocation,
  });
}

async function send(
  client: ChainClient & Pick<SealaryClient, "onSend">,
  signer: Signer,
  tx: Transaction,
  label: string,
): Promise<Submitted> {
  /** Without a time limit, nobody could tell when a transaction that got no answer can no longer apply. */
  if (!tx.timeBounds) throw new Error(`${label} has no time limit, so it was not signed.`);
  const signed = TransactionBuilder.fromXdr(
    await signer.sign(tx.toXdr()),
    client.cfg.networkPassphrase,
  );
  const id = toHex(signed.hash());
  client.onSend?.(id);
  /** After an error the transaction may still have arrived, so only looking it up tells what happened. */
  const sent = await client.server.sendTransaction(signed).catch(() => null);
  if (sent?.status === "ERROR")
    throw new TransactionError(
      `${label} was rejected: ${resultReason(sent.errorResult, signer.publicKey)}`,
      "refused",
      id,
    );
  if (sent?.status === "TRY_AGAIN_LATER")
    throw new TransactionError(
      `${label} was not accepted: the network is busy. Try again in a moment.`,
      "refused",
      id,
    );
  const res = await outcome(client, signed, id, Number(tx.timeBounds.maxTime), label);
  if (res.status === rpc.Api.GetTransactionStatus.SUCCESS)
    return { hash: id, returnValue: res.returnValue };
  if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
    throw new TransactionError(
      `${label} failed: ${resultReason(res.resultXdr, signer.publicKey)} (tx ${id}).`,
      "failed",
      id,
    );
  }
  throw new TransactionError(
    `${label} was not found in time, so it probably did not go through. Look at your history before you try again (tx ${id}).`,
    "unknown",
    id,
  );
}

/** Waits until transaction `id` is in a ledger or can no longer get into one, which is after `expiresAt` (Unix seconds).
This computer's clock has to agree, or a server could call one failed that still goes through, and it would be paid twice.
Nodes can drop a transaction silently, so it is sent again meanwhile. The same one never applies twice. */
async function outcome(
  client: ChainClient,
  signed: Transaction | FeeBumpTransaction,
  id: string,
  expiresAt: number,
  label: string,
): Promise<rpc.Api.GetTransactionResponse> {
  for (;;) {
    try {
      const res = await client.server.pollTransaction(id, { attempts: POLLS_PER_SEND });
      const isOver = Math.min(Number(res.latestLedgerCloseTime), Date.now() / 1000) > expiresAt;
      if (res.status !== rpc.Api.GetTransactionStatus.NOT_FOUND || isOver) return res;
    } catch (cause) {
      /** A failed read says nothing about the transaction, so the wait goes on for as long as it can still apply. */
      if (Date.now() / 1000 > expiresAt)
        throw new TransactionError(
          `${label} could not be confirmed, because Stellar did not answer. It may have gone through, so look at your history before you try again (tx ${id}).`,
          "unknown",
          id,
          { cause },
        );
      await new Promise((resolve) => setTimeout(resolve, POLL_AGAIN_MS));
    }
    await client.server.sendTransaction(signed).catch(() => undefined);
  }
}

const RESULT_REASONS: Record<string, string> = {
  txInsufficientBalance: "the account paying the fee does not have enough XLM",
  txBadSeq: "another transaction from the same account went first; try again",
  txTooLate: "it expired before reaching the network; try again",
  txTooEarly: "it is not valid yet; try again",
  txInsufficientFee: "the fee was too low for the current network load; try again",
  txNoAccount: "the account paying the fee does not exist",
  txBadAuth: "a signature is missing or wrong",
  txSorobanInvalid: "the network refused the contract call's resource limits",
  invokeHostFunctionTrapped: "something it depends on changed at the same moment; try again",
  createAccountUnderfunded: "the wallet does not have enough XLM above its minimum balance",
  paymentUnderfunded: "the wallet does not have enough XLM above its minimum balance",
  pathPaymentStrictReceiveUnderfunded:
    "the wallet does not have enough XLM above its minimum balance",
  pathPaymentStrictReceiveTooFewOffers: "nobody is selling this much right now",
  pathPaymentStrictReceiveOverSendmax: "the price went up; try again",
};

/** A short reason for a rejected or failed transaction, from its result code and, if any, its failed operation's. */
function resultReason(result: xdr.TransactionResult | undefined, feeSource: string): string {
  if (!result) return "no reason was given";
  const inner = result.result;
  const code = inner.type;
  if (code === "txInsufficientBalance") return `${RESULT_REASONS[code]} (${feeSource})`;
  if (inner.type === "txFailed") {
    /** Operations before the failed one report success, although none of them took effect. */
    const opCodes = inner.results.map((op) => (op.type === "opInner" ? op.tr.value.type : op.type));
    const opCode = opCodes.find((name) => !name.endsWith("Success")) ?? "unknown";
    return RESULT_REASONS[opCode] ?? `the operation failed (${opCode})`;
  }
  return RESULT_REASONS[code] ?? `the network refused it (${code})`;
}

/** The RPC refuses a visitor who asks for a long history all at once. */
const TRANSACTIONS_AT_ONCE = 20;

/** The ledger close time (Unix seconds) of each transaction; `null` once the RPC no longer holds it. */
export async function closeTimes(
  client: ChainClient,
  hashes: string[],
): Promise<Map<string, number | null>> {
  const times = new Map<string, number | null>();
  const wanted = [...new Set(hashes)];
  for (let from = 0; from < wanted.length; from += TRANSACTIONS_AT_ONCE) {
    await Promise.all(
      wanted.slice(from, from + TRANSACTIONS_AT_ONCE).map(async (hash) => {
        const tx = await client.server.getTransaction(hash);
        const isFound = tx.status !== rpc.Api.GetTransactionStatus.NOT_FOUND;
        /** The RPC sends `createdAt` as a decimal string, although the SDK types it as a number. */
        times.set(hash, isFound ? Number(tx.createdAt) : null);
      }),
    );
  }
  return times;
}
