import {
  WAITING_KEYS_PER_REQUEST,
  keyHandOver,
  leaveWaitingKeys,
  relayReadingKeys,
  toHex,
  waitingKeyFor,
  type AccountSecrets,
  type History,
  type JoinedLog,
  type WaitingKey,
} from "@sealary/sdk";
import { nowSeconds } from "@/lib/calendar";
import type { KeyState } from "@/lib/key-state";
import { RELAYER_URL } from "./config";
import { leftKeysStore } from "./sealed-stores";

/** Much shorter than the relayer keeps a key, so one that it lost is soon there again. */
const LEAVE_AGAIN_SECONDS = 30 * 86_400;

export type KeyStates = ReadonlyMap<string, KeyState>;

type HandOver = {
  history: History;
  secrets: AccountSecrets;
  /** The Stellar addresses of everyone the company pays or has paid. */
  people: Iterable<string>;
  /** A complete list, since whoever is missing counts as not joined. */
  joined: JoinedLog;
  /** Gets what is known before anything is sent, and again after each step. */
  onStates?: (states: KeyStates) => void;
  /** Calls it off while it waits for its turn. */
  signal?: AbortSignal;
};

/** Sealed keys that the relayer took. They show in the joined list once their round went out. */
const sent = new Set<string>();
const isSent = (sealed: Uint8Array): boolean => sent.has(toHex(sealed));

/** Leaves the keys of `people` with the relayer, and calls `onLeft` for each group that it took. */
async function leaveKeys(
  { history, secrets }: HandOver,
  people: string[],
  onLeft: (people: string[]) => Promise<void>,
): Promise<void> {
  const { token } = history.client.deployment;
  for (let from = 0; from < people.length; from += WAITING_KEYS_PER_REQUEST) {
    const group = people.slice(from, from + WAITING_KEYS_PER_REQUEST);
    const keys: WaitingKey[] = [];
    for (const person of group)
      keys.push(await waitingKeyFor(token, secrets.root, secrets.address, person));
    await leaveWaitingKeys(RELAYER_URL, keys);
    await onLeft(group);
  }
}

async function handOver(work: HandOver): Promise<KeyStates> {
  const { history, secrets, people, joined, onStates } = work;
  const { passed, due, notJoined } = await keyHandOver(history, secrets, people, joined);
  const leftAt = await leftKeysStore.load(secrets);
  const isLeft = (person: string) => leftAt[person] !== undefined;
  const isFresh = (person: string) => (leftAt[person] ?? 0) > nowSeconds() - LEAVE_AGAIN_SECONDS;
  const states = (): KeyStates =>
    new Map<string, KeyState>([
      ...[...passed].map((person) => [person, "passed"] as const),
      ...[...due].map(([person, sealed]) => [person, isSent(sealed) ? "sent" : "due"] as const),
      ...[...notJoined].map((person) => [person, isLeft(person) ? "left" : "notJoined"] as const),
    ]);
  onStates?.(states());

  const unsent = [...due.values()].filter((sealed) => !isSent(sealed));
  const unleft = [...notJoined].filter((person) => !isFresh(person));
  /** The states say what is still to do when the relayer does not answer, and the next call does it. */
  await Promise.allSettled([
    unsent.length > 0 &&
      relayReadingKeys(RELAYER_URL, unsent).then(() => {
        for (const sealed of unsent) sent.add(toHex(sealed));
        onStates?.(states());
      }),
    leaveKeys(work, unleft, async (group) => {
      for (const person of group) leftAt[person] = nowSeconds();
      await leftKeysStore.save(secrets, leftAt);
      onStates?.(states());
    }),
  ]);
  return states();
}

let last: Promise<unknown> = Promise.resolve();

/** Makes sure that all of `people` can open their salaries without the company: passes on the keys of those who joined, and
leaves the others with the relayer. Calls take turns, so that none sends what another is sending. */
export function handOverKeys(work: HandOver): Promise<KeyStates> {
  const next = last.then(() => (work.signal?.aborted ? new Map() : handOver(work)));
  last = next.catch(() => undefined);
  return next;
}
