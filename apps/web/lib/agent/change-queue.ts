type Result = Record<string, unknown>;

/** The user did not say yes to a change: they declined it, did not answer, or could not any more. Nothing was done. */
export class NotApprovedError extends Error {}

const REPEATED =
  "This request was the same as one that was already waiting or running, so it was done only once.";
const SKIPPED =
  "The user did not approve the action before this one, so this one was not shown and nothing was done. Ask the user whether they still want it.";

/** After this many refusals in a row, an agent that goes on asking is not heard for a while. */
const MAX_REFUSALS = 3;
const PAUSE_MINUTES = 10;
const PAUSED = `The user did not approve the last ${MAX_REFUSALS} actions, so Sealary shows them no new one for ${PAUSE_MINUTES} minutes and nothing was done. Ask the user what they want before you try again.`;

/** Runs the changes that agents ask for one at a time, in the order they came. */
export class ChangeQueue {
  private last: Promise<unknown> = Promise.resolve();
  /** The changes that wait or run, by what they ask for. */
  private underway = new Map<string, Promise<Result>>();
  private refusals = 0;
  private refusedInARow = 0;
  private pausedUntil = 0;

  /** Runs `change` after those before it. `request` says all that it asks for: an agent whose request timed out sends the
  same one again, which then gets the result of the first. A change that waited behind a refused one is refused too. */
  async run(request: string, change: () => Promise<Result>): Promise<Result> {
    const earlier = this.underway.get(request);
    if (earlier) return { ...(await earlier), note: REPEATED };
    const refusalsBefore = this.refusals;
    const turn = this.last.then(async () => {
      try {
        if (this.refusals !== refusalsBefore) throw new Error(SKIPPED);
        if (Date.now() < this.pausedUntil) throw new Error(PAUSED);
        return await change();
      } catch (e) {
        if (e instanceof NotApprovedError) this.noteRefusal();
        throw e;
      } finally {
        this.underway.delete(request);
      }
    });
    this.underway.set(request, turn);
    this.last = turn.catch(() => undefined);
    return turn;
  }

  /** Notes that the user approved a change, so earlier refusals no longer count. */
  approved(): void {
    this.refusedInARow = 0;
  }

  private noteRefusal(): void {
    this.refusals++;
    if (++this.refusedInARow < MAX_REFUSALS) return;
    this.refusedInARow = 0;
    this.pausedUntil = Date.now() + PAUSE_MINUTES * 60_000;
  }
}
