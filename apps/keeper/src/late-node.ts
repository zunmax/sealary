import { setTimeout as pause } from "node:timers/promises";
import { Refused } from "service-kit/refused";

const TRIES = 3;
const PAUSE_MS = 5_000;

/** Something is missing that the node may only not have seen yet. */
export class NotSeenYet extends Refused {}

/** Repeats `check` when it fails, unless it refuses for a reason that stays. The node of the RPC that answers can be a few
ledgers behind the one that confirmed a run to its company. */
export async function againWhileBehind<T>(check: () => Promise<T>, pauseMs = PAUSE_MS): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await check();
    } catch (e) {
      const isFinal = e instanceof Refused && !(e instanceof NotSeenYet);
      if (isFinal || attempt === TRIES) throw e;
      await pause(pauseMs);
    }
  }
}
