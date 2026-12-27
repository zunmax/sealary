import { sha256 } from "@noble/hashes/sha2.js";

import type { AccountSecrets } from "../account/keys";
import {
  isGenuineCode,
  isSignedCode,
  openPaymentCode,
  type SignedPaymentCode,
} from "../account/payment-code";
import { toHex } from "../crypto/encryption";
import type { History } from "../stellar/events";
import { SEALED_KEY_BYTES, sealReadingKey } from "./reading-key";
import { LOG_START, readSalaryLog, type LogPosition } from "./salary-log";

/** What a company finds in the token's log: who joined, and which reading keys were passed on. It reads the entries of
everyone, so no server learns whom it employs. */

/** Who joined and which keys were passed on so far, to continue from later. */
export type JoinedLog = LogPosition & {
  /** The payment code of everyone who joined, by their Stellar address, and when they did, in Unix seconds. */
  codes: Record<string, SignedPaymentCode & { at: number }>;
  /** The first half of the SHA-256 hash of each sealed key that was passed on, in hex. */
  passed: string[];
};

/** The log to start {@link syncJoined} with. */
export const emptyJoinedLog = (): JoinedLog => ({ ...LOG_START, codes: {}, passed: [] });

const fingerprint = (sealed: Uint8Array): string => toHex(sha256(sealed).subarray(0, 16));

/** `log` with what was added to the token's log since its position, or since the deployment. It is a copy, unless nothing
was added. */
export async function syncJoined(history: History, log: JoinedLog): Promise<JoinedLog> {
  const { entries, position } = await readSalaryLog(history, log);
  if (entries.length === 0 && position.missing === log.missing) return log;
  const codes = { ...log.codes };
  const passed = [...log.passed];
  for (const entry of entries) {
    if (entry.kind === "join") {
      /** The token's digest does not cover the signature. With a changed one, its owner would count as not joined. */
      if (!isSignedCode(history.client, entry.signed))
        throw new Error("A server changed the list of who joined. Try again later.");
      codes[entry.signed.wallet] = { ...entry.signed, at: entry.at };
    }
    if (entry.kind !== "keys") continue;
    for (let at = 0; at < entry.sealed.length; at += SEALED_KEY_BYTES)
      passed.push(fingerprint(entry.sealed.subarray(at, at + SEALED_KEY_BYTES)));
  }
  return { ...position, codes, passed };
}

/** Who has the reading key that a company made for them, by their Stellar address. */
export type KeyHandOver = {
  passed: Set<string>;
  /** They joined and still need their key, which is sealed for them here. */
  due: Map<string, Uint8Array>;
  /** Their waiting key has to be with the relayer before they join ({@link waitingKeyFor}). */
  notJoined: Set<string>;
};

/** How far the company of `secrets` is with passing each of `people` their reading key. */
export async function keyHandOver(
  { client }: History,
  { root, address }: Pick<AccountSecrets, "root" | "address">,
  people: Iterable<string>,
  log: JoinedLog,
): Promise<KeyHandOver> {
  const known = new Set(log.passed);
  const found: KeyHandOver = { passed: new Set(), due: new Map(), notJoined: new Set() };
  for (const person of new Set(people)) {
    const signed = log.codes[person];
    /** A server could send a code of its own, and would then get the key to read this person's salaries. */
    const code = signed && isGenuineCode(client, signed) ? openPaymentCode(signed.code) : null;
    if (!code) {
      found.notJoined.add(person);
      continue;
    }
    const sealed = await sealReadingKey(root, address, person, code);
    if (known.has(fingerprint(sealed))) found.passed.add(person);
    else found.due.set(person, sealed);
  }
  return found;
}
