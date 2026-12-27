import { hkdf } from "@noble/hashes/hkdf.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { le4, rejectionSample } from "stellar-confidential-token-sdk";

import { concatBytes, utf8 } from "./encryption";

/** A Grumpkin secret number derived from `root`. About one candidate in four is out of range, so up to 64 are tried. */
export function derivedScalar(root: Uint8Array, domain: string, info: Uint8Array): bigint {
  for (let j = 0; j < 64; j++) {
    const k = rejectionSample(hkdf(sha512, root, utf8(domain), concatBytes(info, le4(j)), 32));
    if (k !== null) return k;
  }
  throw new Error("No key could be derived from this signature.");
}
