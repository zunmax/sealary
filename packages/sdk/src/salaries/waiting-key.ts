import { StrKey } from "@stellar/stellar-sdk";
import { hmac } from "@noble/hashes/hmac.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { z } from "zod";

import {
  NONCE_BYTES,
  base64url,
  concatBytes,
  fromBase64url,
  toHex,
  utf8,
} from "../crypto/encryption";
import {
  passedKeyBytes,
  passedKeyFrom,
  readingKeyFor,
  waitingKeyOf,
  type PassedKey,
} from "./reading-key";

/** A company leaves a waiting key with the relayer for each address that it pays before its owner has joined. The relayer
stores it without the address, and finds and opens it only with one, such as that of someone who joins. */

const WAITING_DOMAIN = "sealary/waiting-key/v1";

/** The address is all that protects a stored key, so guessing one is made slow: about 0.1 seconds for each address. */
const SLOW_HASH = { N: 2 ** 15, r: 8, p: 1, dkLen: 64 };
const HALF = 32;
const TAG_BYTES = 16;
const PASSED_KEY_BYTES = 64;
const SEALED_BYTES = NONCE_BYTES + PASSED_KEY_BYTES + TAG_BYTES;

/** A waiting key as the relayer stores it. */
export const waitingKey = z.object({
  /** Stands for the address the key is for, in hex. */
  slot: z.string().regex(/^[0-9a-f]{64}$/),
  sealed: z.string().refine((text) => fromBase64url(text)?.length === SEALED_BYTES),
});
export type WaitingKey = z.infer<typeof waitingKey>;

/** Where the keys for one address wait, and what opens them. */
export type WaitingPlace = { slot: string; secret: Uint8Array };

/** Where the keys for the address `person` wait, on the token contract `token`. */
export async function waitingPlace(token: string, person: string): Promise<WaitingPlace> {
  const salt = utf8(`${WAITING_DOMAIN}/${token}`);
  const hash = await scryptAsync(StrKey.decodeEd25519PublicKey(person), salt, SLOW_HASH);
  return { slot: toHex(hash.subarray(0, HALF)), secret: hash.subarray(HALF) };
}

const cipherKey = (secret: Uint8Array, use: "encrypt" | "decrypt"): Promise<CryptoKey> =>
  crypto.subtle.importKey("raw", secret as BufferSource, "AES-GCM", false, [use]);

/** What the company `company` with the token root `root` leaves for `person`. It is the same every time, so leaving it twice
stores it once. */
export async function waitingKeyFor(
  token: string,
  root: Uint8Array,
  company: string,
  person: string,
): Promise<WaitingKey> {
  const { slot, secret } = await waitingPlace(token, person);
  const readingKey = waitingKeyOf(readingKeyFor(root, person));
  const plain = passedKeyBytes({ company, readingKey });
  /** Several companies use one `secret`, so the nonce comes from the content: only equal contents share one. */
  const nonce = hmac(sha256, secret, plain).subarray(0, NONCE_BYTES);
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce as BufferSource },
    await cipherKey(secret, "encrypt"),
    plain as BufferSource,
  );
  return { slot, sealed: base64url(concatBytes(nonce, new Uint8Array(sealed))) };
}

/** The key in `sealed`, or `null` when `secret` does not open it. Anyone can leave text that is not a key. */
export async function openWaitingKey(
  { secret }: Pick<WaitingPlace, "secret">,
  sealed: string,
): Promise<PassedKey | null> {
  const bytes = fromBase64url(sealed);
  if (!bytes) return null;
  try {
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.subarray(0, NONCE_BYTES) as BufferSource },
      await cipherKey(secret, "decrypt"),
      bytes.subarray(NONCE_BYTES) as BufferSource,
    );
    return passedKeyFrom(new Uint8Array(opened));
  } catch {
    return null;
  }
}
