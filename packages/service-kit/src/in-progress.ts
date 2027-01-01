import type { IncomingMessage, ServerResponse } from "node:http";

import { Tally, openerOf, type Limits, type Opener } from "./tally";

/** Counts what takes up memory until it is done, such as requests that are still arriving and answers that are still being
read. */
export class InProgress {
  private readonly held = new Set<{ opener: Opener; amount: number }>();

  constructor(private readonly limits: Limits) {}

  /** Counts `amount` for who sent `req`. Returns how to give it back, or `null` when there is no room for it. */
  hold(req: IncomingMessage, amount: number): (() => void) | null {
    const entry = { opener: openerOf(req), amount };
    const tally = new Tally(this.limits);
    for (const other of this.held) tally.add(other.opener, other.amount);
    if (!tally.add(entry.opener, amount)) return null;
    this.held.add(entry);
    return () => this.held.delete(entry);
  }

  /** Counts `req` until `stream` closes, and tells whether there was room for it. */
  add(req: IncomingMessage, stream: IncomingMessage | ServerResponse): boolean {
    const giveBack = this.hold(req, 1);
    if (giveBack) stream.once("close", giveBack);
    return giveBack !== null;
  }
}
