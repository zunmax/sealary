import type { rpc } from "@stellar/stellar-sdk";
import { reasonOf } from "service-kit/reason";

import { archivedEvents } from "./archive";
import type { EventFilter } from "./event-filter";
import { indexedEvent } from "./indexed-event";
import { ledgersWithEvents } from "./ledger-list";
import { cursorLedger, endOfLedger } from "./paging-token";
import type { Store } from "./store";

/** Page size the RPC allows for `getEvents`. */
const PAGE_LIMIT = 1000;
/** Ledgers read from the archive at once and stored together. */
const ARCHIVE_BATCH = 64;
/** How many ledgers are read one by one, about four hours of them, before asking again which ones hold events. */
const UNLISTED_PART = 3_000;
/** The RPC drops its oldest ledgers all the time, so the archive is read a little into what the RPC still holds. */
const RETENTION_MARGIN = 60;

/** Stores the events since the last stored one, or since `fromLedger` in an empty store, up to the chain head. */
export async function catchUp(
  server: rpc.Server,
  store: Store,
  filter: EventFilter,
  fromLedger: number,
): Promise<void> {
  await catchUpFromArchive(server, store, filter, fromLedger);
  await catchUpFromRpc(server, store, filter, fromLedger);
}

/** Reads the ledgers that the RPC no longer holds. Each batch moves the cursor, so a restart continues behind it. */
async function catchUpFromArchive(
  server: rpc.Server,
  store: Store,
  filter: EventFilter,
  fromLedger: number,
): Promise<void> {
  for (;;) {
    const cursor = store.cursor();
    /** The cursor can be in the middle of its ledger, so that ledger is read again. */
    const first = cursor === null ? fromLedger : cursorLedger(cursor);
    const { oldestLedger } = await server.getHealth();
    if (first >= oldestLedger) return;
    const { ledgers, last } = await nextPart(filter, first, oldestLedger + RETENTION_MARGIN - 1);
    console.log(
      `indexer: reading ${ledgers.length} of the ledgers ${first} to ${last} from the archive`,
    );
    for (let i = 0; i < ledgers.length; i += ARCHIVE_BATCH) {
      const batch = ledgers.slice(i, i + ARCHIVE_BATCH);
      const events = await Promise.all(batch.map((ledger) => archivedEvents(ledger, filter)));
      const synced = batch.at(-1) ?? last;
      store.savePage(events.flat(), endOfLedger(synced), synced);
    }
    store.savePage([], endOfLedger(last), last);
  }
}

/** The ledgers from `first` to `end` that hold events. When nobody can say which do, it is every ledger of a shorter part,
which ends at `last`. That takes far longer and stores the same events. */
async function nextPart(
  filter: EventFilter,
  first: number,
  end: number,
): Promise<{ ledgers: number[]; last: number }> {
  try {
    return { ledgers: await ledgersWithEvents(filter, first, end), last: end };
  } catch (e) {
    console.error(`indexer: could not list the ledgers with events: ${reasonOf(e)}`);
    const last = Math.min(first + UNLISTED_PART - 1, end);
    return { ledgers: Array.from({ length: last - first + 1 }, (_, i) => first + i), last };
  }
}

/** Pages `getEvents` up to the chain head and stores each page. The RPC scans a bounded window per call, so a short page
is not the end: paging stops once the cursor reaches the latest ledger. */
async function catchUpFromRpc(
  server: rpc.Server,
  store: Store,
  filter: EventFilter,
  fromLedger: number,
): Promise<void> {
  const filters = filter.forRpc;
  for (;;) {
    const cursor = store.cursor();
    const page = await server.getEvents(
      cursor === null
        ? { filters, startLedger: fromLedger, limit: PAGE_LIMIT }
        : { filters, cursor, limit: PAGE_LIMIT },
    );
    const events = page.events.map((ev) =>
      indexedEvent({
        id: ev.id,
        contract: ev.contractId?.toString() ?? "",
        ledger: ev.ledger,
        closedAt: Math.floor(Date.parse(ev.ledgerClosedAt) / 1000),
        txHash: ev.txHash,
        topics: ev.topic,
        value: ev.value,
      }),
    );
    /** The cursor's own ledger may continue on the next page, so only the ledgers before it are complete. */
    const synced = Math.min(cursorLedger(page.cursor) - 1, page.latestLedger);
    store.savePage(events, page.cursor, Math.max(synced, store.syncedLedger()));
    if (cursorLedger(page.cursor) >= page.latestLedger || page.cursor === cursor) return;
  }
}
