import { addressToField, fromBytesBE, toBytes32BE } from "stellar-confidential-token-sdk";

import type { AccountSecrets } from "../account/keys";
import { paymentCodeKeys, spentNumber } from "../account/payment-code";
import { fromHex, toHex } from "../crypto/encryption";
import type { History } from "../stellar/events";
import { SEALED_KEY_BYTES, openReadingKey, openingKeys, type PassedKey } from "./reading-key";
import { isAmount, leafOf, openSalary, sealedFrom } from "./salary-key";
import { LOG_START, readSalaryLog, type LogEntry, type LogPosition } from "./salary-log";

/** What a person finds of their salaries among everyone's. Nobody else can tell which ones they look for. */

/** A salary that was paid to the person's Stellar address. */
export type Salary = {
  /** The private account of the company that paid it. */
  company: string;
  /** Its place in the token's list of salaries, which no other one has. */
  index: number;
  /** In stroops of USDC. */
  amount: bigint;
  /** Its `SealedAmount` as hex: the ephemeral key, the amount and the salt. */
  sealed: string;
  /** The company's reading key or waiting key for the person that opens it, as hex. */
  readingKey: string;
  /** The event that paid it. */
  id: string;
  txHash: string;
  /** Unix seconds. */
  paidAt: number;
  /** The private account it was added to, and the transaction that did so; `null` while it waits. */
  added: { account: string; txHash: string } | null;
};

/** What is known about someone's salaries so far, to continue from later. */
export type SalaryLog = LogPosition & {
  /** The reading keys that companies passed on, and the waiting keys that the relayer did, as hex. */
  readingKeys: { company: string; key: string }[];
  /** How many salaries, of everyone, nobody has claimed yet. A claim could be of any of them. */
  unclaimed: number;
  /** Oldest first. */
  salaries: Salary[];
};

/** The log to start {@link syncSalaries} with. */
export const emptySalaryLog = (): SalaryLog => ({
  ...LOG_START,
  readingKeys: [],
  unclaimed: 0,
  salaries: [],
});

const keyToHex = (key: bigint): string => toHex(toBytes32BE(key));
export const keyFromHex = (hex: string): bigint => fromBytesBE(fromHex(hex));

/** One salary takes a few milliseconds to check, so the page gets a turn after this many. */
const CHECKS_PER_TURN = 10;

/** The salary in `entry` when it was paid to `person` and `readingKey` opens it. Whoever knows that key can hide any amount
with it, but only what the token's list holds can be claimed. */
function ownSalary(
  person: string,
  { company, readingKey }: PassedKey,
  entry: Extract<LogEntry, { kind: "salary" }>,
): Salary | null {
  const { index, id, txHash, at: paidAt } = entry;
  if (entry.company !== company) return null;
  const opened = openSalary(readingKey, sealedFrom(entry.sealed));
  if (!isAmount(opened.amount)) return null;
  if (leafOf(opened, { company, person, paidAt }) !== fromBytesBE(entry.leaf)) return null;
  const { amount } = opened;
  const sealed = toHex(entry.sealed);
  const key = keyToHex(readingKey);
  return { company, index, amount, sealed, readingKey: key, id, txHash, paidAt, added: null };
}

type KnownKey = SalaryLog["readingKeys"][number];

/** Whether `key` can belong to its company. Anyone can pass keys on in the name of a company, but only its own open what it
paid, and all of those follow from one key. Until it paid something, every key has to be tried. */
function isPossible({ company, key }: KnownKey, salaries: Salary[]): boolean {
  const proven = salaries.filter((salary) => salary.company === company);
  const opening = openingKeys(keyFromHex(key)).map(keyToHex);
  return proven.length === 0 || proven.some(({ readingKey }) => opening.includes(readingKey));
}

/** The keys in `entries` that were passed to the holder of `keys`, without those that are `known`. */
async function newKeys(
  entries: LogEntry[],
  keys: ReturnType<typeof paymentCodeKeys>,
  known: KnownKey[],
): Promise<KnownKey[]> {
  const found: KnownKey[] = [];
  for (const entry of entries) {
    if (entry.kind !== "keys") continue;
    for (let at = 0; at < entry.sealed.length; at += SEALED_KEY_BYTES) {
      const passed = await openReadingKey(keys, entry.sealed.subarray(at, at + SEALED_KEY_BYTES));
      if (!passed) continue;
      const { company, readingKey } = passed;
      const key = keyToHex(readingKey);
      const isSame = (other: KnownKey) => other.company === company && other.key === key;
      if (![...known, ...found].some(isSame)) found.push({ company, key });
    }
  }
  return found;
}

/** `log` with a key that the company gave the person itself. A key that is new starts the log again, because it also opens
earlier salaries. */
export function withReadingKey(log: SalaryLog, { company, readingKey }: PassedKey): SalaryLog {
  const key = keyToHex(readingKey);
  if (log.readingKeys.some((known) => known.company === company && known.key === key)) return log;
  return { ...emptySalaryLog(), readingKeys: [...log.readingKeys, { company, key }] };
}

/** What `entries` leave of the salaries in `log`, with those that `readingKeys` open. `spentBy` is the number that a claim of
the salary at an index shows. */
async function follow(
  { unclaimed, salaries: before }: Pick<SalaryLog, "unclaimed" | "salaries">,
  entries: LogEntry[],
  readingKeys: KnownKey[],
  person: string,
  spentBy: (salary: Salary) => string,
): Promise<Pick<SalaryLog, "unclaimed" | "salaries">> {
  const passed = readingKeys.flatMap(({ company, key }) =>
    openingKeys(keyFromHex(key)).map((readingKey) => ({ company, readingKey })),
  );
  let salaries = before.map((salary) => ({ ...salary }));
  const waiting = new Map(
    salaries.filter(({ added }) => added === null).map((salary) => [spentBy(salary), salary]),
  );
  let checks = 0;
  for (const entry of entries) {
    if (entry.kind === "salary") {
      unclaimed += 1;
      for (const key of passed) {
        const salary = ownSalary(person, key, entry);
        if (!salary) continue;
        salaries.push(salary);
        waiting.set(spentBy(salary), salary);
        break;
      }
      checks += 1;
      if (checks % CHECKS_PER_TURN === 0) await new Promise((resolve) => setTimeout(resolve));
    }
    if (entry.kind === "claim") {
      unclaimed -= 1;
      const claimed = waiting.get(toHex(entry.spent));
      if (claimed) claimed.added = { account: entry.account, txHash: entry.txHash };
    }
    if (entry.kind === "return") {
      unclaimed -= 1;
      salaries = salaries.filter(({ index }) => index !== entry.index);
    }
  }
  return { unclaimed, salaries };
}

/** A copy of `log` with what happened to the salaries of `secrets`' wallet since its position, or since the deployment.
Throws when a server sent other salaries than those in the token's own log. */
export async function syncSalaries(
  history: History,
  { owner: person, accountRoot }: Pick<AccountSecrets, "owner" | "accountRoot">,
  log: SalaryLog,
): Promise<SalaryLog> {
  const { entries, position } = await readSalaryLog(history, log);
  const keys = paymentCodeKeys(accountRoot);
  const token = addressToField(history.client.deployment.token);
  const spentBy = ({ index }: Salary) => keyToHex(spentNumber(keys.owner, token, index));

  const known = await follow(log, entries, log.readingKeys, person, spentBy);
  const passed = await newKeys(entries, keys, log.readingKeys);
  const found = passed.filter((key) => isPossible(key, known.salaries));
  if (found.length === 0) return { ...position, ...known, readingKeys: log.readingKeys };

  /** A new key also opens what the company paid before it passed the key on. */
  const start = log.seen > 0 ? await readSalaryLog(history, LOG_START) : null;
  const all = [...(start?.entries.slice(0, log.seen) ?? []), ...entries];
  const late = await follow(emptySalaryLog(), all, found, person, spentBy);
  const places = new Set(known.salaries.map(({ index }) => index));
  const salaries = [
    ...known.salaries,
    ...late.salaries.filter(({ index }) => !places.has(index)),
  ].sort((a, b) => a.index - b.index);
  return {
    ...position,
    missing: Math.max(position.missing, start?.position.missing ?? 0),
    readingKeys: [...log.readingKeys, ...found].filter((key) => isPossible(key, salaries)),
    unclaimed: known.unclaimed,
    salaries,
  };
}
