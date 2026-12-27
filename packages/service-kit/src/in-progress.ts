import type { IncomingMessage, ServerResponse } from "node:http";

import { Tally, openerOf, type Limits, type Opener } from "./tally";

/** Counts requests that are still arriving, or answers that are still being read, since each takes up memory until then. */
export class InProgress {
  private readonly openers = new Set<Opener>();

  constructor(private readonly limits: Limits) {}

  /** Counts `req` until `stream` closes, and tells whether there was room for it. */
  add(req: IncomingMessage, stream: IncomingMessage | ServerResponse): boolean {
    const opener = openerOf(req);
    const tally = new Tally(this.limits);
    for (const other of this.openers) tally.add(other, 1);
    if (!tally.add(opener, 1)) return false;
    this.openers.add(opener);
    stream.once("close", () => this.openers.delete(opener));
    return true;
  }
}
