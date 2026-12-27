import type { ServerResponse } from "node:http";
import { Tally, type Limits, type Opener } from "service-kit/tally";

/** A tab that left this much of earlier calls unread has stopped reading. */
const MAX_UNREAD_BYTES = 256 * 1024;
/** What all tabs together may leave unread. */
const MAX_ALL_UNREAD_BYTES: Limits = {
  visitor: 2 * 1024 * 1024,
  site: 8 * 1024 * 1024,
  everyone: 64 * 1024 * 1024,
};

/** The open responses that carry calls to Sealary tabs. What a tab does not read stays in the memory of this service, so a
tab that leaves too much is let go before the next call is added. */
export class CallStreams {
  private readonly tabs = new Map<ServerResponse, Opener>();

  /** Counts what `tab` leaves unread until it closes. */
  add(tab: ServerResponse, opener: Opener): void {
    this.tabs.set(tab, opener);
    tab.once("close", () => this.tabs.delete(tab));
  }

  /** Writes `line` to `tab`, or lets the tab go when that would leave too much unread. */
  write(tab: ServerResponse, opener: Opener, line: string): void {
    const bytes = Buffer.byteLength(line);
    const unread = new Tally(MAX_ALL_UNREAD_BYTES);
    for (const [other, itsOpener] of this.tabs) unread.add(itsOpener, other.writableLength);
    if (tab.writableLength + bytes > MAX_UNREAD_BYTES || !unread.add(opener, bytes)) tab.destroy();
    else tab.write(line);
  }
}
