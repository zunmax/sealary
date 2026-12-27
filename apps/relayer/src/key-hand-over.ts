import {
  KEYS_PER_ROUND,
  amongDecoys,
  base64,
  isSignedCode,
  openPaymentCode,
  openWaitingKey,
  sealPassedKey,
  waitingPlace,
  type LogPosition,
  type SealaryClient,
  type readSalaryLog,
} from "@sealary/sdk";
import { reasonOf } from "service-kit/reason";

import type { JoinedPerson, Store } from "./store";

type Outside = {
  /** The token's log after `position`, checked against the token's own digest. */
  readLog: (position: LogPosition) => ReturnType<typeof readSalaryLog>;
  /** Calls the token's `pass_keys` with sealed keys. */
  publish: (sealed: Uint8Array) => Promise<void>;
};

/** How many people's waiting keys are opened for one round. The slow search for a person's place was done when they joined:
here, the time it takes would tell others that a company left a key. */
const PEOPLE_PER_ROUND = 50;

/** Passes sealed reading keys on in rounds of the same size. One goes out when somebody joins and one every `roundSeconds`,
with decoys where no key is due, so that neither their number nor their time tells whether a company pays someone. */
export class KeyHandOver {
  private last: Promise<void> = Promise.resolve();
  /** The run that has not started yet, which everyone who asks meanwhile shares. */
  private next: Promise<void> | null = null;
  /** In Unix seconds. The first round after a start is due at once, since the last one may have failed. */
  private nextRoundAt = 0;

  constructor(
    private readonly client: SealaryClient,
    private readonly store: Store,
    private readonly outside: Outside,
    private readonly roundSeconds: number,
  ) {}

  /** Finds who joined since the last run, and sends a round when one is due. A failure is logged, and the next run tries
  again. */
  run(): Promise<void> {
    this.next ??= this.last = this.last
      .then(() => {
        this.next = null;
        return this.handOver();
      })
      .catch((e: unknown) => {
        console.error(`relayer: passing on keys failed: ${reasonOf(e)}`);
      });
    return this.next;
  }

  private async handOver(): Promise<void> {
    if (await this.noteNewPeople()) this.nextRoundAt = 0;
    const now = Math.floor(Date.now() / 1000);
    if (now < this.nextRoundAt) return;
    await this.queueWaitingKeys(now);
    const round = this.store.nextKeys(KEYS_PER_ROUND);
    await this.outside.publish(amongDecoys(round.map((key) => Buffer.from(key, "base64"))));
    this.store.notePublished(round, now);
    this.nextRoundAt = now + this.roundSeconds;
  }

  /** Whether anyone joined since the last time. */
  private async noteNewPeople(): Promise<boolean> {
    const { entries, position } = await this.outside.readLog(this.store.position());
    /** An incomplete read cannot be continued, so the next one starts from the same place again. */
    if (position.missing > 0) {
      console.warn(
        `relayer: ${position.missing} entries of the salary list are missing, so nobody new gets a key. Is the indexer running?`,
      );
      return false;
    }
    const people: JoinedPerson[] = [];
    for (const entry of entries) {
      if (entry.kind !== "join") continue;
      /** The token's digest does not cover the signature, which the token itself has checked. */
      if (!isSignedCode(this.client, entry.signed))
        throw new Error("The indexer changed the signature of someone who joined.");
      const { wallet, code } = entry.signed;
      people.push({ ...(await waitingPlace(this.client.deployment.token, wallet)), code });
    }
    this.store.noteJoined(people, position);
    return people.length > 0;
  }

  /** Seals the waiting keys of people who joined for their payment codes, and queues them for a round. A company could not do
  this for someone who had not joined. Text that is not a key is dropped. */
  private async queueWaitingKeys(now: number): Promise<void> {
    for (const { slot, secret, code } of this.store.peopleWithKeys(PEOPLE_PER_ROUND)) {
      const owner = openPaymentCode(code);
      for (const { sealed, batch } of this.store.waitingKeys(slot)) {
        const passed = await openWaitingKey({ secret }, sealed);
        const again = passed && owner && base64(await sealPassedKey(owner, passed));
        this.store.queueWaiting({ slot, sealed }, again, batch, now);
      }
    }
  }
}
