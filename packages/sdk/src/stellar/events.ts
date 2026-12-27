import {
  IndexerClient,
  hybridFetchEvents,
  type ConfidentialEvent,
} from "stellar-confidential-token-sdk";
import { z } from "zod";

import type { SealaryClient } from "./network";
import { parseFrom } from "./outside-data";
import { closeTimes } from "./tx";

/** Close times by ledger number, and the ledger the next page starts at. */
const closeTimesPage = z.object({
  closedAt: z.record(z.string(), z.number()),
  next: z.number().nullable(),
});

/** Where full event history comes from; without an indexer only the RPC's last ~7 days are readable. */
export type History = { client: SealaryClient; indexerUrl?: string };

/** The indexer client. With `account`, its history holds only the events that name that account, which is all that its
balance and activity need. The last 7 days or so still come from the RPC, for the whole token. */
export const indexerFor = (history: History, account?: string): IndexerClient | undefined =>
  history.indexerUrl
    ? new IndexerClient({
        baseUrl: account
          ? `${history.indexerUrl.replace(/\/?$/, "/")}accounts/${account}/`
          : history.indexerUrl,
      })
    : undefined;

/** Token events since the deployment, or after `startCursor`; older history is limited to `account`'s. */
export async function tokenEvents(
  history: History,
  account: string,
  startCursor?: string,
): Promise<{ events: ConfidentialEvent[]; cursor?: string }> {
  const { fromLedger } = history.client.deployment;
  const { events, cursor } = await hybridFetchEvents(history.client, indexerFor(history, account), {
    fromLedger,
    startCursor,
  });
  return { events, cursor };
}

/** Close times (Unix seconds) the indexer holds for token-event ledgers in `[start, end]`. */
async function indexedCloseTimes(
  history: History,
  start: number,
  end: number,
): Promise<Map<number, number>> {
  const times = new Map<number, number>();
  if (!history.indexerUrl) return times;
  const url = new URL(
    `contracts/${history.client.cfg.contracts.token}/ledgers`,
    history.indexerUrl.replace(/\/?$/, "/"),
  );
  url.searchParams.set("endLedger", String(end));
  for (let from: number | null = start; from !== null;) {
    url.searchParams.set("startLedger", String(from));
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`The indexer did not answer (HTTP ${res.status}).`);
    const body = parseFrom("The indexer", closeTimesPage, await res.json());
    for (const [ledger, at] of Object.entries(body.closedAt)) times.set(Number(ledger), at);
    /** A page that does not move forward would loop forever. */
    from = body.next !== null && body.next > from ? body.next : null;
  }
  return times;
}

/** Before Stellar's smart contracts existed. */
const EARLIEST_TIME = Date.UTC(2024, 0) / 1000;
/** For a computer whose clock is behind. */
const CLOCK_ERROR_SECONDS = 86_400;

/** The time that a server gave, or `null` when no ledger can have closed then. Pages draw a chart from the first time on. */
function possibleTime(at: number | null | undefined): number | null {
  const latest = Date.now() / 1000 + CLOCK_ERROR_SECONDS;
  return Number.isInteger(at) && at && at >= EARLIEST_TIME && at <= latest ? at : null;
}

/** Fills `at` on each entry: from the indexer, then from the RPC for what the indexer does not have. A date is not worth
failing for, so without an answer from the indexer the entries that the RPC no longer holds keep `null`. */
export async function stampTimes<T extends { ledger: number; txHash: string; at: number | null }>(
  history: History,
  entries: T[],
): Promise<void> {
  if (entries.length === 0) return;
  const ledgers = entries.map((e) => e.ledger);
  const indexed = await indexedCloseTimes(
    history,
    Math.min(...ledgers),
    Math.max(...ledgers),
  ).catch(() => new Map<number, number>());
  for (const e of entries) e.at = possibleTime(indexed.get(e.ledger));
  const missing = entries.filter((e) => e.at === null);
  const fromRpc = await closeTimes(
    history.client,
    missing.map((e) => e.txHash),
  );
  for (const e of missing) e.at = possibleTime(fromRpc.get(e.txHash));
}
