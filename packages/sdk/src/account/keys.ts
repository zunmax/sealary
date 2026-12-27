import { StrKey } from "@stellar/stellar-sdk";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { deriveKeys, deriveSk, le4, type KeyPair } from "stellar-confidential-token-sdk";

import { derivedScalar } from "../crypto/derived-scalar";
import { concatBytes, toHex, utf8 } from "../crypto/encryption";
import { signedBy, type MessageSigner } from "../crypto/signed-message";
import { contractExists } from "../stellar/deploy";
import type { SealaryClient } from "../stellar/network";
import {
  accountAddress,
  accountKeysFromRoot,
  keysMessage,
  type AccountKeys,
} from "./contract-account";
import { paymentCodeText } from "./payment-code";

/** The two secrets that every key derives from. */
export type Roots = {
  /** The 64-byte root of the keys bound to the token, from {@link tokenRoot}: confidential keys, auditor, notes. */
  root: Uint8Array;
  /** The 64-byte wallet signature over {@link keysMessage}, which names no token: the Sealary account's signing keys, the
  payment code, access keys, fee wallet and browser-storage key derive from it. */
  accountRoot: Uint8Array;
};

/** Everything a wallet's private account can do, derived from one wallet signature that is never stored or sent anywhere. */
export type AccountSecrets = Roots & {
  /** The wallet (G-address) that signed, which holds public USDC. */
  owner: string;
  /** The Sealary account (C-address), which holds the private balance and shows nobody whose wallet it belongs to. */
  address: string;
  /** Keys that authorize the Sealary account: Ed25519 and ML-DSA-65. */
  signing: AccountKeys;
  /** The Sealary account's confidential key set on the token. */
  keys: KeyPair;
};

const AUDITOR_KEY_DOMAIN = "sealary/auditor/v1/key";
const PAYROLL_ROOT_DOMAIN = "sealary/payroll/v1/root";
const SALARY_EPHEMERAL_DOMAIN = "sealary/payroll/v1/salary-ephemeral";
const TOKEN_ROOT_DOMAIN = "sealary/token-root/v1";
const REFERENCE_DOMAIN = "sealary/reference/v1";
const STORAGE_DOMAIN = "sealary/storage/v1";

/** The root of the keys bound to `token`; a new token deployment gets new confidential keys from the same signature. */
export const tokenRoot = (accountRoot: Uint8Array, token: string): Uint8Array =>
  hkdf(sha512, accountRoot, utf8(TOKEN_ROOT_DOMAIN), utf8(token), 64);

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

/** The wallet signed the sign-in message in another way than when it was set up, so its keys open nothing it has. */
export class SignatureMismatch extends Error {
  override readonly name = "SignatureMismatch";
  constructor() {
    super(
      "This wallet's signature does not match the one it was set up with. Sign with the wallet that set it up.",
    );
  }
}

/** Derives the secrets of `owner`'s private account from one wallet signature. They are checked against `paymentCode`, the
code that the wallet has already, or against an account on chain. When there is neither, the wallet signs a second time,
because one that signs differently each time would set up keys it could never rebuild. */
export async function unlockAccount(
  client: SealaryClient,
  signMessage: MessageSigner,
  owner: string,
  paymentCode: string | null = null,
): Promise<AccountSecrets> {
  const message = keysMessage(owner, client.cfg.networkPassphrase);
  const accountRoot = await signedBy(signMessage, owner, message);
  const roots = { root: tokenRoot(accountRoot, client.deployment.token), accountRoot };
  /** An account's address follows from its keys, so finding one there is proof enough. */
  const isKnown =
    paymentCode === paymentCodeText(accountRoot) ||
    (await contractExists(client, secretsFromRoots(client, roots, owner).address));
  if (!isKnown && paymentCode !== null) throw new SignatureMismatch();
  if (!isKnown && !sameBytes(await signedBy(signMessage, owner, message), accountRoot)) {
    throw new Error(
      "This wallet signs the same message differently each time, so it cannot hold a private account.",
    );
  }
  return secretsFromRoots(client, roots, owner);
}

/** The secrets of `owner`'s private account from roots that were kept since {@link unlockAccount}. */
export function secretsFromRoots(
  client: SealaryClient,
  { root, accountRoot }: Roots,
  owner: string,
): AccountSecrets {
  const signing = accountKeysFromRoot(accountRoot);
  const address = accountAddress(client, signing);
  const { sk, addrF } = deriveSk(root, client.deployment.token, address);
  return { root, accountRoot, owner, address, signing, keys: deriveKeys(sk, addrF) };
}

/** A short name for `id`, such as an address, that nobody without the account's secret can match with it. */
export const privateReference = ({ accountRoot }: Roots, id: string): string =>
  toHex(hkdf(sha512, accountRoot, utf8(REFERENCE_DOMAIN), utf8(id), 3));

/** The key under which a browser keeps `name` for this account. It stays readable after the owner disconnects, so it says
neither whose it is nor which account it belongs to. */
export const storageKey = ({ accountRoot }: Roots, name: string): string =>
  `sealary:own:${toHex(hkdf(sha512, accountRoot, utf8(STORAGE_DOMAIN), utf8(name), 16))}`;

/** The auditor secret of `epoch`. Revoking access moves the account to the next epoch, so keys handed out earlier stop
reading new activity. */
export const auditorSecret = (root: Uint8Array, epoch: number): bigint =>
  derivedScalar(root, AUDITOR_KEY_DOMAIN, le4(epoch));

/** The confidential key set of the payroll contract at `payroll`, from its employer's token root. */
export function payrollKeys(root: Uint8Array, token: string, payroll: string): KeyPair {
  const { sk, addrF } = deriveSk(
    hkdf(sha512, root, utf8(PAYROLL_ROOT_DOMAIN), utf8(payroll), 32),
    token,
    payroll,
  );
  return deriveKeys(sk, addrF);
}

/** The ephemeral secret of the salary that run `runId` of `payroll` pays the address `employee`. It is the same every time,
so the company can make the salary's lock again, as when it continues a run. */
export const salaryEphemeral = (
  root: Uint8Array,
  payroll: string,
  runId: number,
  employee: string,
): bigint =>
  derivedScalar(
    root,
    SALARY_EPHEMERAL_DOMAIN,
    concatBytes(
      StrKey.decodeContract(payroll),
      le4(runId),
      StrKey.decodeEd25519PublicKey(employee),
    ),
  );
