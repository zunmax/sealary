import { sha256 } from "@noble/hashes/sha2.js";
import {
  auditorPublicKey,
  pointToBytes,
  type ChainClient,
  type KeyPair,
} from "stellar-confidential-token-sdk";

import { auditorIdOf, ownAuditor } from "../account/auditor";
import { auditorSecret, type AccountSecrets } from "../account/keys";
import { base64url, concatBytes } from "../crypto/encryption";
import { Refusal } from "./refusal";

/** An agent reads the public keys that its payments are encrypted for from a server, which could name keys of its own and
then read the amounts. The owner of its budget notes the true ones in the budget, and the agent accepts only those. */

/** The public keys that a payment to an account is encrypted for: its own, and that of its auditor. */
export type PayeeKeys = { viewingKey: KeyPair["Y"]; auditorKey: KeyPair["Y"] };

/** The true keys as the owner noted them, each as a short mark. */
export type NotedKeys = {
  /** Marks of the owner's auditor key and of those that follow it when the owner revokes access to the ledger. */
  auditors: string[];
  /** The mark of each payee's keys, by address. */
  payees: ReadonlyMap<string, string>;
};

/** How often an owner can revoke access before the agent needs a new budget. */
const AUDITOR_KEYS = 32;
/** How many people's keys are read at the same time. */
const READS_AT_ONCE = 20;

const MARK_BYTES = 16;
const markOf = (...keys: KeyPair["Y"][]): string =>
  base64url(sha256(concatBytes(...keys.map(pointToBytes))).slice(0, MARK_BYTES));
const payeeMark = ({ viewingKey, auditorKey }: PayeeKeys): string => markOf(viewingKey, auditorKey);

async function payeeKeys(client: ChainClient, payee: string): Promise<PayeeKeys> {
  const account = await client.confidentialBalance(payee);
  if (!account) throw new Error(`${payee} has not set up a private account yet.`);
  const { viewingPublicKey: viewingKey, auditorId } = account;
  return { viewingKey, auditorKey: await client.auditorKey(auditorId) };
}

/** Notes the keys for an agent that pays `payees` out of the money of `owner`. */
export async function noteKeys(
  client: ChainClient,
  owner: Pick<AccountSecrets, "root" | "address">,
  payees: string[],
): Promise<NotedKeys> {
  const { epoch } = await ownAuditor(client, owner);
  const marks: [string, string][] = [];
  for (let from = 0; from < payees.length; from += READS_AT_ONCE) {
    const group = payees.slice(from, from + READS_AT_ONCE);
    const read = async (payee: string): Promise<[string, string]> => [
      payee,
      payeeMark(await payeeKeys(client, payee)),
    ];
    marks.push(...(await Promise.all(group.map(read))));
  }
  return {
    auditors: Array.from({ length: AUDITOR_KEYS }, (_, i) =>
      markOf(auditorPublicKey(auditorSecret(owner.root, epoch + i))),
    ),
    payees: new Map(marks),
  };
}

const changed = (whose: string) =>
  new Refusal(
    `${whose} changed since this budget was set. The owner has to save the budget again before the agent can use the new one.`,
  );

/** The auditor key of `owner`, if it is one of those in `noted`. */
export async function notedAuditorKey(
  client: ChainClient,
  owner: string,
  { auditors }: NotedKeys,
): Promise<KeyPair["Y"]> {
  const key = await client.auditorKey(await auditorIdOf(client, owner));
  if (!auditors.includes(markOf(key))) throw changed("The key of the owner's ledger");
  return key;
}

/** The keys of `payee`, if they are those in `noted`. */
export async function notedPayeeKeys(
  client: ChainClient,
  payee: string,
  { payees }: NotedKeys,
): Promise<PayeeKeys> {
  const keys = await payeeKeys(client, payee);
  if (payees.get(payee) !== payeeMark(keys)) throw changed(`A key of ${payee}`);
  return keys;
}
