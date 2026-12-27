import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { REQUEST_TIMEOUT_MS, sendJson, sendNothing, sendProblem } from "service-kit/http";
import { InProgress } from "service-kit/in-progress";
import { reasonOf } from "service-kit/reason";
import { RequestLimit, TOO_MANY_REQUESTS } from "service-kit/request-limit";

import type { Store } from "./store";

const MAX_LIMIT = 1000;
/** About how long a new ledger takes to close and be indexed. */
const SYNC_SECONDS = 10;
/** How many answers may wait to be read at once, each with up to about 1 MB. */
const MAX_UNREAD = { visitor: 50, site: 100, everyone: 400 };

const ledgerParam = (value: string | null, fallback: number): number | null => {
  if (value === null || value === "") return fallback;
  return /^\d{1,10}$/.test(value) ? Number(value) : null;
};

/** Serves the confidential-token SDK's indexer API. Nothing about a request is logged. Under `/accounts/{address}`,
`events` returns only those that name the address, which is all its wallet needs. Of USDC, only fees are kept. */
export function indexerServer(store: Store, contracts: Set<string>): Server {
  /** A page asks for its account and for new salaries every 30 seconds, and a whole office can share one address. */
  const requests = new RequestLimit(1_200, 60);
  const unread = new InProgress(MAX_UNREAD);

  function route(req: IncomingMessage, res: ServerResponse) {
    const retryAfter = requests.secondsToWait(req);
    if (retryAfter > 0) return sendProblem(res, 429, TOO_MANY_REQUESTS, { retryAfter });
    if (!unread.add(req, res)) return sendProblem(res, 429, TOO_MANY_REQUESTS, { retryAfter: 1 });
    if (req.method === "OPTIONS") return sendNothing(res);
    if (req.method !== "GET") return sendProblem(res, 405, "Only GET is served.");
    /** The path is exactly what the client sent, so it may not be a valid URL, such as "//". */
    const url = URL.parse(req.url ?? "/", "http://indexer");
    if (!url) return sendProblem(res, 400, "The path is not valid.");
    const [, account = null, path = url.pathname] =
      /^\/accounts\/([A-Z0-9]{56})(\/.*)$/.exec(url.pathname) ?? [];
    const synced = store.syncedLedger();
    if (path === "/health") return sendJson(res, 200, { latest_synced_ledger: synced });

    const [, contract, list] = /^\/contracts\/([A-Z0-9]{56})\/(events|ledgers)$/.exec(path) ?? [];
    if (!contract || !contracts.has(contract))
      return sendProblem(res, 404, "There is nothing at this path.");
    const start = ledgerParam(url.searchParams.get("startLedger"), 0);
    const end = ledgerParam(url.searchParams.get("endLedger"), synced);
    if (start === null || end === null)
      return sendProblem(res, 400, "startLedger and endLedger must be ledger numbers.");
    if (list === "ledgers") {
      const rows = store.closeTimes(contract, start, end, MAX_LIMIT);
      const last = rows.length === MAX_LIMIT ? rows.at(-1) : undefined;
      return sendJson(res, 200, {
        closedAt: Object.fromEntries(rows.map((r) => [String(r.ledger), r.closedAt])),
        /** The `startLedger` of the following page. */
        next: last ? last.ledger + 1 : null,
      });
    }
    /** Serving a range not fully indexed would let a client rebuild a balance from missing events. */
    if (end > synced)
      return sendProblem(res, 503, `Indexed up to ledger ${synced} only.`, {
        retryAfter: SYNC_SECONDS,
      });

    const limitParam = Number(url.searchParams.get("limit") ?? MAX_LIMIT);
    const limit =
      Number.isInteger(limitParam) && limitParam > 0 ? Math.min(limitParam, MAX_LIMIT) : MAX_LIMIT;
    const cursor = url.searchParams.get("cursor");
    const { rows, next } = store.events(contract, start, end, cursor, limit, account);
    return sendJson(res, 200, {
      events: rows.map((r) => ({
        id: `${r.ledger}-${r.txHash}-op-${r.op}-event-${r.ev}`,
        ledger: r.ledger,
        txHash: r.txHash,
        ledgerClosedAt: new Date(r.closedAt * 1000).toISOString(),
        topic: JSON.parse(r.topic) as unknown,
        value: JSON.parse(r.value) as unknown,
      })),
      cursor: next,
      latestLedger: synced,
    });
  }

  return createServer({ requestTimeout: REQUEST_TIMEOUT_MS }, (req, res) => {
    /** Every answer is public chain data, so any site may read it. */
    res.setHeader("access-control-allow-origin", "*");
    try {
      route(req, res);
    } catch (e) {
      const id = sendProblem(res, 502, "The indexer could not answer. Try again in a moment.");
      console.error(`indexer: request ${id} failed: ${reasonOf(e)}`);
    }
  });
}
