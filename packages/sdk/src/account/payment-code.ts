import { Address, StrKey, xdr } from "@stellar/stellar-sdk";
import {
  H,
  fromBytesBE,
  isCanonicalFr,
  poseidonWithDomain,
  scalarMul,
  toBytes32BE,
  type KeyPair,
} from "stellar-confidential-token-sdk";
import { z } from "zod";

import { SHORT_POINT_BYTES, fromShortPoint, shortPoint } from "../crypto/curve-point";
import { derivedScalar } from "../crypto/derived-scalar";
import { base64url, concatBytes, fromBase64url } from "../crypto/encryption";
import { isSignedBy, signedBy, type MessageSigner } from "../crypto/signed-message";
import type { SealaryClient } from "../stellar/network";
import type { AccountSecrets } from "./keys";

/** Each person makes one payment code for their Stellar address when they first sign in, and joins the token with it. A
company can pay the address before that, but nobody can claim or read those salaries without the keys of the code. */
export type PaymentCode = {
  /** The Grumpkin point that companies seal keys for ({@link sealReadingKey}). */
  viewingKey: KeyPair["Y"];
  /** Stands for the secret number that claims salaries. */
  owner: bigint;
};

/** The two secret numbers behind a {@link PaymentCode}. */
export type PaymentCodeKeys = { viewing: bigint; owner: bigint };

const VIEWING_DOMAIN = "sealary/payment-code/v2/viewing";
const OWNER_DOMAIN = "sealary/payment-code/v2/owner";
const NUMBER_BYTES = 32;

/** What each hash is for; must equal the numbers in `circuits/claim`. */
const OWNER = 1001n;
const SPENT = 1006n;

/** The payment code keys of the wallet whose sign-in signature is `accountRoot`. They serve no other purpose, and name no
token, so a code outlives a new token deployment. */
export const paymentCodeKeys = (accountRoot: Uint8Array): PaymentCodeKeys => ({
  viewing: derivedScalar(accountRoot, VIEWING_DOMAIN, new Uint8Array()),
  owner: derivedScalar(accountRoot, OWNER_DOMAIN, new Uint8Array()),
});

/** What stands for the secret number `owner` in a payment code. */
export const ownerNumber = (owner: bigint): bigint => poseidonWithDomain(OWNER, [owner]);

/** The number that a claim of the salary at `index` spends, so that nobody claims it twice. `token` is the token's address
as a number. Only the person with the secret number `owner` can tell which salary it stands for. */
export const spentNumber = (owner: bigint, token: bigint, index: number): bigint =>
  poseidonWithDomain(SPENT, [owner, token, BigInt(index)]);

/** The payment code of the wallet whose sign-in signature is `accountRoot`, as text. It is the same every time. */
export function paymentCodeText(accountRoot: Uint8Array): string {
  const { viewing, owner } = paymentCodeKeys(accountRoot);
  const point = shortPoint(scalarMul(viewing, H));
  return base64url(concatBytes(point, toBytes32BE(ownerNumber(owner))));
}

/** The payment code in `text`, or `null` when it is not a valid one. */
export function openPaymentCode(text: string): PaymentCode | null {
  const bytes = fromBase64url(text);
  if (bytes?.length !== SHORT_POINT_BYTES + NUMBER_BYTES) return null;
  const viewingKey = fromShortPoint(bytes.subarray(0, SHORT_POINT_BYTES));
  const owner = fromBytesBE(bytes.subarray(SHORT_POINT_BYTES));
  return viewingKey && isCanonicalFr(owner) ? { viewingKey, owner } : null;
}

/** A payment code with proof that it belongs to `wallet`, so that it can come from a server nobody has to trust. */
export const signedPaymentCode = z.object({
  wallet: z.string().refine((text) => StrKey.isValidEd25519PublicKey(text)),
  code: z.string().length(87),
  /** The wallet's Ed25519 signature, as base64url. */
  signature: z.string().length(86),
});
export type SignedPaymentCode = z.infer<typeof signedPaymentCode>;

/** `contracts/token` writes the same text to check the signature. */
const paymentCodeMessage = (token: string, code: string): string =>
  [
    "Sealary payment code",
    "",
    "Sign this to receive private salaries at this wallet. It is free and moves no money. Everyone can see that this wallet uses Sealary, and whoever made this code gets the salaries, so sign it only in Sealary.",
    "",
    `Code: ${code}`,
    `Token: ${token}`,
  ].join("\n");

/** Has the wallet behind the secrets sign its payment code, as a message and never as a transaction. */
export async function signPaymentCode(
  { deployment }: SealaryClient,
  signMessage: MessageSigner,
  { owner, accountRoot }: Pick<AccountSecrets, "owner" | "accountRoot">,
): Promise<SignedPaymentCode> {
  const code = paymentCodeText(accountRoot);
  const signature = await signedBy(signMessage, owner, paymentCodeMessage(deployment.token, code));
  return { wallet: owner, code, signature: base64url(signature) };
}

/** Whether `wallet` signed this code for the token. The token takes no other, so one from its log always is. */
export function isSignedCode(
  { deployment }: SealaryClient,
  { wallet, code, signature }: SignedPaymentCode,
): boolean {
  const message = paymentCodeMessage(deployment.token, code);
  const bytes = fromBase64url(signature);
  return bytes !== null && isSignedBy(wallet, message, bytes);
}

/** Whether `wallet` signed this code for the token, and keys can be sealed for it. The token takes a code without that. */
export const isGenuineCode = (client: SealaryClient, signed: SignedPaymentCode): boolean =>
  isSignedCode(client, signed) && openPaymentCode(signed.code) !== null;

/** The arguments of the token's `join`. Nobody has to authorize that call, because the wallet signed the code. */
export function joinArgs({ wallet, code, signature }: SignedPaymentCode): xdr.ScVal[] {
  const bytes = [code, signature].map((text) => fromBase64url(text) ?? new Uint8Array());
  return [new Address(wallet).toScVal(), ...bytes.map((part) => xdr.ScVal.scvBytes(part))];
}
