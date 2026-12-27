import { Address, Keypair, hash, scValToNative, xdr } from "@stellar/stellar-sdk";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { parseContractErrorCode, type ChainClient } from "stellar-confidential-token-sdk";

import { utf8 } from "../crypto/encryption";
import { contractAddress } from "../stellar/deploy";
import type { SealaryClient } from "../stellar/network";
import { SimulationError, invokeAs, signedCall, type AccountAuth, type Actor } from "../stellar/tx";

const KEYS_MESSAGE_DOMAIN = "sealary/keys/v4";
/** Must equal `ML_DSA_CONTEXT` in `contracts/account`. */
const ML_DSA_CONTEXT = utf8("sealary/account/v1");
const ED25519_DOMAIN = "sealary/account/v1/ed25519";
const ML_DSA_DOMAIN = "sealary/account/v1/ml-dsa";
/** Must equal `MAX_VALUE_LEN` in `contracts/account`. */
const MAX_VALUE_BYTES = 60 * 1024;

/** The one message whose wallet signature is the account root, from which every key derives. It names no token, so the
signing keys stay the same when a new token is deployed. The wallet shows this text, and any site can ask for the same
signature, so it opens with what signing it gives away. */
export const keysMessage = (owner: string, networkPassphrase: string): string =>
  [
    "Sign in to Sealary",
    "Sign this only in the Sealary app. Any site that gets this signature can spend your private balance and read its history.",
    KEYS_MESSAGE_DOMAIN,
    networkPassphrase,
    owner,
  ].join("\n");

/** The signing keys of a Sealary account, derived from the account root. */
export type AccountKeys = {
  ed25519: Keypair;
  mlDsa: { publicKey: Uint8Array; secretKey: Uint8Array };
};

export function accountKeysFromRoot(root: Uint8Array): AccountKeys {
  const seed = (domain: string) => hkdf(sha512, root, utf8(domain), new Uint8Array(), 32);
  return {
    ed25519: Keypair.fromRawEd25519Seed(seed(ED25519_DOMAIN)),
    mlDsa: ml_dsa65.keygen(seed(ML_DSA_DOMAIN)),
  };
}

const addr = (a: string): xdr.ScVal => new Address(a).toScVal();
const field = (name: string, val: xdr.ScVal) =>
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val });
const bytes = (b: Uint8Array) => xdr.ScVal.scvBytes(b);

/** The contract's `Signers` struct; without post-quantum protection only Ed25519 is required. */
function signersVal(keys: AccountKeys, isPostQuantum: boolean): xdr.ScVal {
  return xdr.ScVal.scvMap([
    field("ed25519", bytes(keys.ed25519.rawPublicKey())),
    field("ml_dsa", isPostQuantum ? bytes(keys.mlDsa.publicKey) : xdr.ScVal.scvVoid()),
  ]);
}

/** The address of the account that the factory creates for the `Signers` struct `signers`, created or not. */
export const accountAddressOf = (signers: xdr.ScVal, { cfg, deployment }: SealaryClient): string =>
  contractAddress(deployment.accountFactory, hash(signers.toXdr()), cfg.networkPassphrase);

/** The address of the Sealary account that `keys` control, created or not. It says nothing about the wallet whose
signature the keys come from. */
export const accountAddress = (client: SealaryClient, keys: AccountKeys): string =>
  accountAddressOf(signersVal(keys, true), client);

/** Signs as the account: always Ed25519, plus ML-DSA-65 while post-quantum protection is on, over the same payload. */
export function accountAuth(keys: AccountKeys, isPostQuantum: boolean): AccountAuth {
  return (payload) =>
    xdr.ScVal.scvMap([
      field("ed25519", bytes(keys.ed25519.sign(payload))),
      field(
        "ml_dsa",
        isPostQuantum
          ? bytes(ml_dsa65.sign(payload, keys.mlDsa.secretKey, { context: ML_DSA_CONTEXT }))
          : xdr.ScVal.scvVoid(),
      ),
    ]);
}

/** One contract call a Sealary account makes as itself. */
export type AccountCall = { contract: string; method: string; args: xdr.ScVal[] };

/** What a new account claims, registers and stores while it is created. `feeWallet` pays its network fees later. */
export type AccountSetup = {
  auditorId: number;
  auditorKey: Uint8Array;
  registerData: xdr.ScVal;
  feeWallet: string;
};

/** The call that creates the account `keys` control. That account signs it itself, so anyone can send and pay for it. */
export const accountCreation = (
  { deployment }: SealaryClient,
  keys: AccountKeys,
  { auditorId, auditorKey, registerData, feeWallet }: AccountSetup,
): AccountCall => ({
  contract: deployment.accountFactory,
  method: "create",
  args: [
    signersVal(keys, true),
    xdr.ScVal.scvU32(auditorId),
    bytes(auditorKey),
    registerData,
    addr(feeWallet),
  ],
});

/** The first argument of the contract's `apply`: a list of its `Call` structs. */
const callsVal = (calls: AccountCall[]): xdr.ScVal =>
  xdr.ScVal.scvVec(
    calls.map(({ contract, method, args }) =>
      xdr.ScVal.scvMap([
        field("args", xdr.ScVal.scvVec(args)),
        field("contract", addr(contract)),
        field("function", xdr.ScVal.scvSymbol(method)),
      ]),
    ),
  );

/** `calls` as the Sealary account of `actor`, signed for a relayer to send. */
export const signedCalls = (
  client: SealaryClient,
  actor: Actor,
  calls: AccountCall[],
  label: string,
): Promise<xdr.Operation> =>
  signedCall(client, actor, actor.account, "apply", [callsVal(calls), xdr.ScVal.scvVec([])], label);

/** A change of one vault entry from `before`, the value that was read, to `after`; `null` stands for no entry. */
export type VaultChange = { key: Uint8Array; before: Uint8Array | null; after: Uint8Array | null };

/** `AccountError::VaultConflict` in `contracts/account`. */
const VAULT_CONFLICT = 4;

/** Someone with the same keys, usually another device or tab, changed the notes since they were read. Nothing was applied. */
export class VaultConflict extends Error {
  override readonly name = "VaultConflict";
  constructor(options?: ErrorOptions) {
    super(
      "Your notes were changed on another device or tab a moment ago, so nothing was done. Try again.",
      options,
    );
  }
}

/** Reads and changes one Sealary account. */
export class AccountClient {
  constructor(
    readonly client: ChainClient,
    readonly id: string,
  ) {}

  /** Whether the account currently requires an ML-DSA signature. */
  async isPostQuantum(): Promise<boolean> {
    const signers = scValToNative(await this.client.simulate(this.id, "signers", [])) as {
      ml_dsa?: Uint8Array | null;
    };
    return signers.ml_dsa != null;
  }

  /** The Stellar account that pays this account's network fees. */
  async feeWallet(): Promise<string> {
    return String(scValToNative(await this.client.simulate(this.id, "fee_wallet", [])));
  }

  /** Turns post-quantum protection on or off; signed with the keys in force now. */
  async setPostQuantum(actor: Actor, keys: AccountKeys, isPostQuantum: boolean): Promise<void> {
    await invokeAs(
      this.client,
      actor,
      this.id,
      "set_signers",
      [signersVal(keys, isPostQuantum)],
      "Changing your account's protection",
    );
  }

  async get(key: Uint8Array): Promise<Uint8Array | null> {
    const value = scValToNative(await this.client.simulate(this.id, "get", [bytes(key)])) as
      Uint8Array | null | undefined;
    return value ?? null;
  }

  /** The change that stores `after` under `key` in place of what is there now, or deletes the entry when it is `null`. */
  async replace(key: Uint8Array, after: Uint8Array | null): Promise<VaultChange> {
    return { key, before: await this.get(key), after };
  }

  /** Makes `calls` as the account and applies the vault `changes` in one transaction: all of it or none. Throws
  {@link VaultConflict} when an entry is no longer what its change starts from. */
  async apply(
    actor: Actor,
    calls: AccountCall[],
    changes: VaultChange[],
    label: string,
  ): Promise<void> {
    /** The contract refuses these too, but with an error code that other contracts in the call also use. */
    if (changes.some(({ after }) => after !== null && after.length > MAX_VALUE_BYTES)) {
      throw new Error(
        "These notes are too long to store. Remove some people or shorten names and roles.",
      );
    }
    const changeVals = changes.map(({ key, before, after }) =>
      xdr.ScVal.scvMap([
        field("expected", before ? bytes(sha256(before)) : xdr.ScVal.scvVoid()),
        field("key", bytes(key)),
        field("value", after ? bytes(after) : xdr.ScVal.scvVoid()),
      ]),
    );
    const args = [callsVal(calls), xdr.ScVal.scvVec(changeVals)];
    try {
      await invokeAs(this.client, actor, this.id, "apply", args, label);
    } catch (e) {
      const isConflict =
        e instanceof SimulationError &&
        e.contract === this.id &&
        parseContractErrorCode(e.message) === VAULT_CONFLICT;
      throw isConflict ? new VaultConflict({ cause: e }) : e;
    }
  }
}
