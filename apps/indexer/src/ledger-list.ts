/** Which old ledgers hold events to store. The archive has one file per ledger and about 17,000 ledgers a day, so reading
only these takes seconds instead of minutes for each day. */
import { z } from "zod";

import { EXPLORER_URL, HORIZON_URL } from "./config";
import type { EventFilter } from "./event-filter";
import { cursorLedger, endOfLedger } from "./paging-token";

/** The most records that both servers give at once. */
const PAGE_LIMIT = 200;
const REQUEST_TIMEOUT_MS = 30_000;

/** Both servers page in the same way, and their ids start with the ledger, as the RPC's do. */
const pageSchema = z.object({
  _links: z.object({ next: z.object({ href: z.string() }) }),
  _embedded: z.object({ records: z.array(z.object({ id: z.string() })) }),
});

/** The ledgers from `first` to `last` of the records at `url`. */
async function ledgersOf(url: string, first: number, last: number): Promise<number[]> {
  const ledgers: number[] = [];
  let next = new URL(url);
  next.search = new URLSearchParams({
    order: "asc",
    limit: String(PAGE_LIMIT),
    cursor: endOfLedger(first - 1),
  }).toString();
  for (;;) {
    const res = await fetch(next, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`${next.host} answered with HTTP ${res.status}.`);
    const { _links: links, _embedded: page } = pageSchema.parse(await res.json());
    const found = page.records.map(({ id }) => cursorLedger(id));
    ledgers.push(...found.filter((ledger) => ledger <= last));
    if (found.length < PAGE_LIMIT || found.some((ledger) => ledger > last)) return ledgers;
    next = new URL(links.next.href, next);
  }
}

/** The ledgers from `first` to `last` that hold an event `filter` wants, in order. Stellar Expert lists the events of the
token, and Horizon lists the payments to the treasury. */
export async function ledgersWithEvents(
  { token, treasury }: EventFilter,
  first: number,
  last: number,
): Promise<number[]> {
  const lists = await Promise.all([
    ledgersOf(`${EXPLORER_URL}/contract/${token}/events`, first, last),
    ledgersOf(`${HORIZON_URL}/accounts/${treasury}/effects`, first, last),
  ]);
  return [...new Set(lists.flat())].sort((a, b) => a - b);
}
