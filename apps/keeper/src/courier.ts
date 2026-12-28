import {
  LOST_AFTER_SECONDS,
  MIN_TRANSFER,
  NotATransfer,
  TooManyBurns,
  deliverTransfer,
  transferStatus,
  type SealaryClient,
} from "@sealary/sdk";
import { reasonOf } from "service-kit/reason";
import type { Signer } from "stellar-confidential-token-sdk";

import { nowSeconds } from "./clock";
import { RETRY_SECONDS } from "./config";
import type { Store, WaitingTransfer } from "./store";

/** Circle blocks a caller that sends more than 40 requests a second. */
const CHECKS_AT_ONCE = 20;
/** One transaction can hold hundreds of burns, and all transfers share one account that delivers one after another. */
const MAX_BURNS = 20;
const BURNS_IN_TURN = 3;
/** After this the recipient can still deliver the transfer in the app. */
const GIVE_UP_SECONDS = 24 * 3600;

/** Often for a transfer just sent, then less and less, down to once a minute. */
const nextCheck = ({ addedAt }: WaitingTransfer): number =>
  nowSeconds() + Math.min(60, Math.max(3, Math.floor((nowSeconds() - addedAt) / 10)));

/** Twice as long after each delivery that failed, because a failed transaction costs the keeper its fee. */
export const retryPause = ({ failures }: Pick<WaitingTransfer, "failures">): number =>
  RETRY_SECONDS * 2 ** Math.max(0, failures - 1);

/** When to try a failed transfer again: after its pause, but once more at the end of its day at the latest. */
export const retryAt = (
  transfer: Pick<WaitingTransfer, "addedAt" | "failures">,
  now: number,
): number => Math.min(now + retryPause(transfer), transfer.addedAt + GIVE_UP_SECONDS);

/** The burns to deliver now. After each failure others come first, so one that never works does not hold them up. */
export function burnsInTurn<T>(undelivered: T[], failures: number): T[] {
  const start = undelivered.length ? (failures * BURNS_IN_TURN) % undelivered.length : 0;
  return [...undelivered.slice(start), ...undelivered.slice(0, start)].slice(0, BURNS_IN_TURN);
}

/** Delivers every transfer that Circle has signed. The statuses are read together, and the deliveries sent one after
another, since one account pays for all of them. */
export async function deliverDueTransfers(
  client: SealaryClient,
  signer: Signer,
  store: Store,
): Promise<void> {
  const checks = store.dueTransfers(nowSeconds(), CHECKS_AT_ONCE).map((transfer) => ({
    transfer,
    status: transferStatus(client, transfer, { smallest: MIN_TRANSFER, most: MAX_BURNS }),
  }));
  await Promise.allSettled(checks.map(({ status }) => status));
  for (const { transfer, status } of checks) {
    const name = `a transfer from domain ${transfer.domain}`;
    try {
      const { undelivered, isConfirming, isSeen } = await status;
      const errors: unknown[] = [];
      for (const burn of burnsInTurn(undelivered, transfer.failures)) {
        /** A burn that cannot be paid out yet does not hold back the others in its transaction. */
        await deliverTransfer(client, signer, burn).then(
          () => console.log(`keeper: delivered ${name}`),
          (e: unknown) => errors.push(e),
        );
      }
      if (errors.length > 0) {
        transfer.failures += 1;
        throw errors[0];
      }
      if (undelivered.length > BURNS_IN_TURN) {
        store.postponeTransfer(transfer, nowSeconds());
        continue;
      }
      /** Anyone can hand in a made-up hash, so one that Circle does not know leaves the queue sooner. */
      if (
        isConfirming &&
        nowSeconds() - transfer.addedAt < (isSeen ? GIVE_UP_SECONDS : LOST_AFTER_SECONDS)
      ) {
        store.postponeTransfer(transfer, nextCheck(transfer));
        continue;
      }
      store.removeTransfer(transfer);
    } catch (e) {
      const isHopeless =
        e instanceof NotATransfer ||
        e instanceof TooManyBurns ||
        nowSeconds() - transfer.addedAt >= GIVE_UP_SECONDS;
      if (isHopeless) store.removeTransfer(transfer);
      else store.postponeTransfer(transfer, retryAt(transfer, nowSeconds()));
      console.error(
        `keeper: ${name} failed and was ${isHopeless ? "dropped" : "postponed"}: ${reasonOf(e)}`,
      );
    }
  }
}
