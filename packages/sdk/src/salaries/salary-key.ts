import { StrKey } from "@stellar/stellar-sdk";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import {
  DOMAIN,
  Fp,
  Fr,
  H,
  commit,
  decryptWithDomain,
  deriveTransferBlind,
  ecdh,
  fpAdd,
  fromBytesBE,
  scalarMul,
  toBytes32BE,
  type KeyPair,
  type SpenderTransferEvent,
} from "stellar-confidential-token-sdk";

import { curvePoint } from "../crypto/curve-point";
import { concatBytes, utf8 } from "../crypto/encryption";
import { salaryLeaf, salaryLock, salaryOrigin } from "./salary-list";

const SALARY_DOMAIN = "sealary/salary/v2";
const PAYEE_DOMAIN = "sealary/salary-payee/v1";

/** Token amounts are i128; anything above this is the output of a wrong key. */
const MAX_AMOUNT = 1n << 127n;

/** Whether a decrypted `amount` can be one. A wrong key yields a random 254-bit number, which passes with odds near
2^-127, so one that passes was read with the right key. */
export const isAmount = (amount: bigint): boolean => amount < MAX_AMOUNT;

/** What the token publishes of a hidden amount: the sender's ephemeral key, the amount and its salt. */
export type SealedAmount = { rE: KeyPair["Y"]; vTilde: bigint; sigma: bigint };

export const sealedAmount = ({ rE, vTilde, sigmaANew }: SpenderTransferEvent): SealedAmount => ({
  rE,
  vTilde,
  sigma: sigmaANew,
});

const POINT_BYTES = 64;
const SALT_AT = POINT_BYTES + 32;

/** The {@link SealedAmount} in the 128 bytes that the token's log has of a salary. */
export function sealedFrom(bytes: Uint8Array): SealedAmount {
  const rE = curvePoint(bytes.subarray(0, POINT_BYTES));
  if (!rE) throw new Error("A server sent a salary that Stellar cannot have. Try again later.");
  return {
    rE,
    vTilde: fromBytesBE(bytes.subarray(POINT_BYTES, SALT_AT)),
    sigma: fromBytesBE(bytes.subarray(SALT_AT)),
  };
}

/** What makes every salary of a person look different: a number that changes the viewing key it is hidden with, and the salt
of its lock. Whoever knows `shared` can compute both: the company from its ephemeral secret, and the person from
the reading key. */
function salaryNumbers(shared: bigint): { shift: bigint; salt: bigint } {
  const numberFor = (use: string) =>
    fromBytesBE(sha512(concatBytes(utf8(`${SALARY_DOMAIN}/${use}`), toBytes32BE(shared))));
  /** Grumpkin counts its points modulo Fp, so only this field adds two of its secret numbers. */
  return { shift: Fp.create(numberFor("viewing")), salt: Fr.create(numberFor("salt")) };
}

/** Where a salary goes: the viewing key its amount is hidden with, and the lock that only its person can open. */
export type SalaryTarget = { viewingKey: KeyPair["Y"]; lock: bigint };

/** The target of the salary that a company pays `person` with the ephemeral secret `ephemeral`. `readingKey` is the secret
that opens it: the reading key for this person, or their waiting key. */
export function salaryTarget(person: string, readingKey: bigint, ephemeral: bigint): SalaryTarget {
  const readingPoint = scalarMul(readingKey, H);
  const { shift, salt } = salaryNumbers(ecdh(ephemeral, readingPoint));
  return {
    viewingKey: readingPoint.add(scalarMul(shift, H)),
    lock: salaryLock(person, salt),
  };
}

/** A salary as someone with its reading key sees it. */
export type OpenedSalary = {
  /** The secret that opens this one amount and nothing else. */
  shared: bigint;
  salt: bigint;
  amount: bigint;
  /** The blinding of the amount's commitment. */
  blinding: bigint;
};

/** Opens a salary with a reading key. The amount of someone else's salary comes out random, which {@link isAmount} tells. */
export function openSalary(readingKey: bigint, { rE, vTilde, sigma }: SealedAmount): OpenedSalary {
  const { shift, salt } = salaryNumbers(ecdh(readingKey, rE));
  const shared = ecdh(fpAdd(readingKey, shift), rE);
  return {
    shared,
    salt,
    amount: amountOf(shared, { vTilde, sigma }),
    blinding: deriveTransferBlind(shared, sigma),
  };
}

/** The amount that `shared` opens. Finding another secret that gives an amount too takes about 2^127 tries. */
export const amountOf = (
  shared: bigint,
  { vTilde, sigma }: Pick<SealedAmount, "vTilde" | "sigma">,
): bigint => decryptWithDomain(vTilde, DOMAIN.TRANSFER_AMOUNT, shared, sigma);

/** Who paid a salary to whom, and when, in Unix seconds. */
export type SalaryOwner = { company: string; person: string; paidAt: number };

/** The leaf that a salary has in the token's list when it holds what `opened` says and belongs to `person`. */
export const leafOf = (
  { salt, amount, blinding }: Pick<OpenedSalary, "salt" | "amount" | "blinding">,
  { company, person, paidAt }: SalaryOwner,
): bigint =>
  salaryLeaf(commit(amount, blinding), salaryLock(person, salt), salaryOrigin(company, paidAt));

/** Hides or shows a 32-byte note for the auditor of an account, whose key and the ephemeral key of the payment give
`shared`. The salt is new for every payment, so no two notes are hidden with the same bytes. */
export function maskedNote(
  domain: string,
  shared: bigint,
  sigma: bigint,
  note: Uint8Array,
): Uint8Array {
  const mask = sha256(concatBytes(utf8(domain), toBytes32BE(shared), toBytes32BE(sigma)));
  return note.map((byte, i) => byte ^ (mask[i] ?? 0));
}

/** The note of a salary: the Stellar address it is for, which only the company and its accountants can read. */
export const sealPayee = (
  person: string,
  ephemeral: bigint,
  auditorKey: KeyPair["Y"],
  sigma: bigint,
): Uint8Array =>
  maskedNote(
    PAYEE_DOMAIN,
    ecdh(ephemeral, auditorKey),
    sigma,
    StrKey.decodeEd25519PublicKey(person),
  );

export const openPayee = (
  note: Uint8Array,
  auditorSecret: bigint,
  { rE, sigma }: Pick<SealedAmount, "rE" | "sigma">,
): string =>
  StrKey.encodeEd25519PublicKey(maskedNote(PAYEE_DOMAIN, ecdh(auditorSecret, rE), sigma, note));
