import type { IncomingMessage } from "node:http";

import { siteOf, visitorOf } from "./request-limit";

/** Who sent a request, and the site they are in. */
export type Opener = { visitor: string; site: string };

export const openerOf = (req: IncomingMessage): Opener => ({
  visitor: visitorOf(req),
  site: siteOf(req),
});

/** The most that one visitor, one site and everyone together may have. A whole office can be one visitor. */
export type Limits = Record<keyof Opener | "everyone", number>;

/** Adds up something for each visitor, each site and everyone. */
export class Tally {
  private readonly totals = new Map<string, number>();

  constructor(private readonly limits: Limits) {}

  /** Adds `amount` for `opener` unless that goes over one of the limits, and tells whether it did. */
  add({ visitor, site }: Opener, amount: number): boolean {
    const sums = [
      [`visitor ${visitor}`, this.limits.visitor],
      [`site ${site}`, this.limits.site],
      ["everyone", this.limits.everyone],
    ] as const;
    const withAmount = (name: string) => (this.totals.get(name) ?? 0) + amount;
    if (sums.some(([name, limit]) => withAmount(name) > limit)) return false;
    for (const [name] of sums) this.totals.set(name, withAmount(name));
    return true;
  }
}
