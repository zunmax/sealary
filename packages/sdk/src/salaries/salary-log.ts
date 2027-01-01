import { sha256 } from "@noble/hashes/sha2.js";
import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { fromBytesBE } from "stellar-confidential-token-sdk";
import { z } from "zod";

import type { SignedPaymentCode } from "../account/payment-code";
import { base64url, concatBytes, fromHex, toHex } from "../crypto/encryption";
import { SALARY_EVENTS, SPENDER_TRANSFER_EVENT, salaryNote } from "../salary-event";
import { ContractLog, type ContractEvent } from "../stellar/contract-events";
import type { History } from "../stellar/events";
import { addressXdr } from "./salary-list";

/** Everything that happened to salaries, of all companies and people, in the order of the token's own log. Everyone reads all
of it, so that no server learns whom a person or a company looks for. */

/** What one entry says; `index` is a salary's place in the token's list. */
type Said =
  | { kind: "salary"; company: string; sealed: Uint8Array; leaf: Uint8Array; index: number }
  | { kind: "claim"; account: string; spent: Uint8Array }
  | { kind: "join"; signed: SignedPaymentCode; code: Uint8Array }
  | { kind: "keys"; sealed: Uint8Array }
  | { kind: "return"; company: string; index: number };

/** One entry. `at` is when its ledger closed, in Unix seconds. */
export type LogEntry = Said & Pick<ContractEvent, "id" | "txHash" | "at">;

/** How far the log was read, to continue from later. */
export type LogPosition = {
  cursor?: string;
  /** How many entries were read. */
  seen: number;
  /** What the token's own log has as its digest after those, as hex. */
  digest: string;
  /** How many more the token has logged. Above zero, a server left some out, and the read cannot be continued: the next one
  has to start from an earlier position. */
  missing: number;
};

/** The position before the first entry. */
export const LOG_START: LogPosition = { seen: 0, digest: "00".repeat(32), missing: 0 };

const JOINED_EVENT = "joined";
const KEYS_PASSED_EVENT = "keys_passed";
/** The events of the log, each with how many addresses follow its name in the topics. */
const LOGGED_EVENTS = { ...SALARY_EVENTS, [JOINED_EVENT]: 1, [KEYS_PASSED_EVENT]: 0 };

const bytes = z.instanceof(Uint8Array);
const joined = z.object({ code: bytes, signature: bytes });
const keysPassed = z.object({ sealed: bytes });
const salaryFields = z.object({
  r_e_point: bytes,
  v_tilde: bytes,
  sigma_a_new: bytes,
  v_tilde_aud_r: bytes,
  r_tilde_aud_r: bytes,
  leaf: bytes.optional(),
  index: bytes.optional(),
  spent: bytes.optional(),
});

const indexOf = (index: Uint8Array): number => Number(fromBytesBE(index));

/** What a `spender_transfer` event says about a salary; `null` when it is one of the library itself. */
function saidOfSalary([, from, to]: string[], value: unknown): Said | null {
  const event = salaryFields.parse(value);
  const { leaf, index, spent } = event;
  const note = salaryNote({
    vAudR: fromBytesBE(event.v_tilde_aud_r),
    rAudR: fromBytesBE(event.r_tilde_aud_r),
  });
  if (note?.kind === "salary" && from && leaf && index) {
    const sealed = concatBytes(event.r_e_point, event.v_tilde, event.sigma_a_new);
    return { kind: "salary", company: from, sealed, leaf, index: indexOf(index) };
  }
  if (note?.kind === "claim" && to && spent) return { kind: "claim", account: to, spent };
  if (note?.kind === "return" && to && index)
    return { kind: "return", company: to, index: indexOf(index) };
  return null;
}

function said(name: string, people: string[], value: unknown): Said | null {
  const [person] = people;
  if (name === SPENDER_TRANSFER_EVENT) return saidOfSalary(people, value);
  if (name === KEYS_PASSED_EVENT) return { kind: "keys", ...keysPassed.parse(value) };
  if (name !== JOINED_EVENT || !person) return null;
  const { code, signature } = joined.parse(value);
  const signed = { wallet: person, code: base64url(code), signature: base64url(signature) };
  return { kind: "join", signed, code };
}

function logEntry({ id, topics, value, txHash, at }: ContractEvent): LogEntry | null {
  const [name = "", ...people] = topics.map(String);
  const entry = said(name, people, value);
  return entry && { ...entry, id, txHash, at };
}

function indexBytes(index: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, index);
  return out;
}

function timeBytes(unixSeconds: number): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, BigInt(unixSeconds));
  return out;
}

/** The bytes that `Entry` in `contracts/token` describes: the number of the entry's kind, and what the log holds of it. */
function loggedBytes(entry: LogEntry): Uint8Array {
  const numbered = (kind: number, ...parts: Uint8Array[]) =>
    concatBytes(Uint8Array.of(kind), ...parts);
  switch (entry.kind) {
    case "salary":
      return numbered(
        1,
        addressXdr(entry.company),
        entry.sealed,
        entry.leaf,
        indexBytes(entry.index),
        timeBytes(entry.at),
      );
    case "claim":
      return numbered(2, addressXdr(entry.account), entry.spent);
    case "join":
      return numbered(3, addressXdr(entry.signed.wallet), entry.code);
    case "keys":
      return numbered(4, entry.sealed);
    case "return":
      return numbered(5, addressXdr(entry.company), indexBytes(entry.index));
  }
}

/** `SalaryLog` of `contracts/token`: how many entries there were, and a digest of them all. */
const tokenLog = z.object({ events: z.number(), digest: bytes });

/** How often the log is read on while new entries keep coming. A server that adds entries of its own fails after these. */
const READ_ATTEMPTS = 5;

/** The entries after `position`, and the position behind them. Throws when a server sent others than those in the token's
own log. */
export async function readSalaryLog(
  history: History,
  position: LogPosition,
): Promise<{ entries: LogEntry[]; position: LogPosition }> {
  const { token } = history.client.deployment;
  const readLogged = async () =>
    tokenLog.parse(scValToNative(await history.client.simulate(token, "salary_log", [])));
  const topics = Object.entries(LOGGED_EVENTS).map(([name, people]) => [
    xdr.ScVal.scvSymbol(name).toXdr("base64"),
    ...Array.from({ length: people }, () => "*"),
  ]);
  const log = new ContractLog(history, token, logEntry, { topics });
  let { cursor } = position;
  let entries: LogEntry[] = [];
  let seen: number;
  let logged: z.infer<typeof tokenLog>;
  let attempt = 0;
  /** The digest is read before the events, so that an entry made in between does not count as missing. The events then go
  beyond the digest, so both are read on from there. */
  do {
    logged = await readLogged();
    const next = await log.readAfter(cursor);
    entries = [...entries, ...next.entries];
    cursor = next.cursor ?? cursor;
    seen = position.seen + entries.length;
    attempt += 1;
  } while (seen > logged.events && attempt < READ_ATTEMPTS);
  let digest = fromHex(position.digest);
  for (const entry of entries) digest = sha256(concatBytes(digest, loggedBytes(entry)));
  const isSame = seen < logged.events || toHex(digest) === toHex(logged.digest);
  if (seen > logged.events || !isSame)
    throw new Error("A server sent salaries that are not the ones on Stellar. Try again later.");
  return {
    entries,
    position: { cursor, seen, digest: toHex(digest), missing: logged.events - seen },
  };
}
