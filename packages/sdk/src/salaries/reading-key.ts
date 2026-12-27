import { StrKey } from "@stellar/stellar-sdk";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  H,
  ecdh,
  fromBytesBE,
  isCanonicalFr,
  randomScalar,
  scalarMul,
  toBytes32BE,
} from "stellar-confidential-token-sdk";

import type { PaymentCode, PaymentCodeKeys } from "../account/payment-code";
import { SHORT_POINT_BYTES, fromShortPoint, shortPoint } from "../crypto/curve-point";
import { derivedScalar } from "../crypto/derived-scalar";
import { NONCE_BYTES, base64url, concatBytes, fromBase64url, utf8 } from "../crypto/encryption";
import { shuffled } from "../crypto/shuffled";

/** A company reads the salaries of each person with a key of its own making, so it can pay an address before anyone has
signed in with it. Once the person joined, they get that key over the token, sealed for their payment code. Nobody else can
tell from it who gets a key, or from which company. */

const READING_DOMAIN = "sealary/payroll/v1/reading-key";
const WAITING_DOMAIN = "sealary/payroll/v1/waiting-key";
const PASSING_DOMAIN = "sealary/payroll/v1/passing-ephemeral";
const CIPHER_DOMAIN = "sealary/passed-key/v1";

const KEY_BYTES = 32;
const ADDRESS_BYTES = 32;
const TAG_BYTES = 16;

/** Must equal `SEALED_KEY_LENGTH` in `contracts/token`. */
export const SEALED_KEY_BYTES = SHORT_POINT_BYTES + KEY_BYTES + ADDRESS_BYTES + TAG_BYTES;

/** The key that the company with the token root `root` reads the salaries of `person` with. Only the two of them ever have
it. */
export const readingKeyFor = (root: Uint8Array, person: string): bigint =>
  derivedScalar(root, READING_DOMAIN, StrKey.decodeEd25519PublicKey(person));

/** The key for what a person is paid before they have `readingKey`. It waits at the relayer until they join. `readingKey`
gives it too, but it does not give `readingKey`, so the relayer cannot read what is paid later. */
export const waitingKeyOf = (readingKey: bigint): bigint =>
  derivedScalar(toBytes32BE(readingKey), WAITING_DOMAIN, new Uint8Array());

/** Every key that opens a salary for someone who has `readingKey`. */
export const openingKeys = (readingKey: bigint): bigint[] => [readingKey, waitingKeyOf(readingKey)];

/** A reading key or a waiting key, and the account of the company that made it. */
export type PassedKey = { company: string; readingKey: bigint };

export const passedKeyBytes = ({ company, readingKey }: PassedKey): Uint8Array =>
  concatBytes(toBytes32BE(readingKey), StrKey.decodeContract(company));

/** The key that {@link passedKeyBytes} wrote, or `null` when the bytes are not a valid one. */
export function passedKeyFrom(bytes: Uint8Array): PassedKey | null {
  if (bytes.length !== KEY_BYTES + ADDRESS_BYTES) return null;
  const readingKey = fromBytesBE(bytes.subarray(0, KEY_BYTES));
  if (readingKey === 0n || !isCanonicalFr(readingKey)) return null;
  return { company: StrKey.encodeContract(bytes.subarray(KEY_BYTES)), readingKey };
}

/** The reading key of `person` as text that the company gives them itself, for when the token cannot pass it on. Whoever has
it can read what the company pays this person, and cannot claim any of it. */
export const readingKeyText = (root: Uint8Array, company: string, person: string): string =>
  base64url(passedKeyBytes({ company, readingKey: readingKeyFor(root, person) }));

/** The reading key in `text`, or `null` when it is not a valid one. */
export function openReadingKeyText(text: string): PassedKey | null {
  const bytes = fromBase64url(text);
  return bytes && passedKeyFrom(bytes);
}

/** Each secret encrypts one message only, so the nonce can stay the same. */
const NONCE = new Uint8Array(NONCE_BYTES);

async function cipherKey(shared: bigint, use: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const key = sha256(concatBytes(utf8(CIPHER_DOMAIN), toBytes32BE(shared)));
  return crypto.subtle.importKey("raw", key as BufferSource, "AES-GCM", false, [use]);
}

/** Seals `passed` for the holder of the payment code with `viewingKey`, as the token's `pass_keys` takes it. */
async function sealFor(
  { viewingKey }: Pick<PaymentCode, "viewingKey">,
  passed: PassedKey,
  ephemeral: bigint,
): Promise<Uint8Array> {
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: NONCE },
    await cipherKey(ecdh(ephemeral, viewingKey), "encrypt"),
    passedKeyBytes(passed) as BufferSource,
  );
  return concatBytes(shortPoint(scalarMul(ephemeral, H)), new Uint8Array(sealed));
}

/** Seals the reading key of `person`, who has the payment code `code`, for the token's `pass_keys`. The bytes are always the
same, so a company recognises among all passed keys those that it has sent already. */
export function sealReadingKey(
  root: Uint8Array,
  company: string,
  person: string,
  code: PaymentCode,
): Promise<Uint8Array> {
  const info = concatBytes(StrKey.decodeEd25519PublicKey(person), shortPoint(code.viewingKey));
  const passed = { company, readingKey: readingKeyFor(root, person) };
  return sealFor(code, passed, derivedScalar(root, PASSING_DOMAIN, info));
}

/** Seals a key for `code` as someone who has nothing but that key, such as the relayer. */
export const sealPassedKey = (code: PaymentCode, passed: PassedKey): Promise<Uint8Array> =>
  sealFor(code, passed, randomScalar());

/** Looks like a sealed key and opens for nobody. */
const decoyKey = (): Uint8Array =>
  concatBytes(
    shortPoint(scalarMul(randomScalar(), H)),
    crypto.getRandomValues(new Uint8Array(SEALED_KEY_BYTES - SHORT_POINT_BYTES)),
  );

/** The relayer writes sealed keys to Stellar in groups of this many. */
export const KEYS_PER_ROUND = 8;

/** Up to {@link KEYS_PER_ROUND} `sealed` keys in a random order, filled up with decoys, so that nobody can count them. */
export function amongDecoys(sealed: Uint8Array[]): Uint8Array {
  const decoys = Array.from({ length: KEYS_PER_ROUND - sealed.length }, decoyKey);
  return concatBytes(...shuffled([...sealed, ...decoys]));
}

/** The key in `sealed`, or `null` when it is for someone else than the holder of the payment code keys. */
export async function openReadingKey(
  { viewing }: PaymentCodeKeys,
  sealed: Uint8Array,
): Promise<PassedKey | null> {
  /** Anyone can publish bytes that hold no point. */
  const ephemeral = fromShortPoint(sealed.subarray(0, SHORT_POINT_BYTES));
  if (!ephemeral) return null;
  try {
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: NONCE },
      await cipherKey(ecdh(viewing, ephemeral), "decrypt"),
      sealed.subarray(SHORT_POINT_BYTES) as BufferSource,
    );
    return passedKeyFrom(new Uint8Array(opened));
  } catch {
    return null;
  }
}
