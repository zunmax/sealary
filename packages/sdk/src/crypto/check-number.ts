import { sha256 } from "@noble/hashes/sha2.js";

import { concatBytes, toHex, utf8 } from "./encryption";

/** Too long for anyone to find another text with the same number. */
const CHECK_NUMBER_BYTES = 10;

/** A short number for the whole of `text`, which two people compare to be sure that nobody swapped it on its way. */
export function checkNumber(text: string): string {
  const hash = sha256(concatBytes(utf8("sealary/check-number/v1/"), utf8(text)));
  return (toHex(hash.slice(0, CHECK_NUMBER_BYTES)).match(/.{4}/g) ?? []).join(" ");
}
