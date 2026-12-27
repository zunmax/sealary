import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";

import { endOfLedger, eventId } from "./paging-token";
import { indexerServer } from "./server";
import { Store } from "./store";

const CONTRACT = `C${"A".repeat(55)}`;
const ACCOUNT = `C${"B".repeat(55)}`;
type Page = { events: { id: string; ledger: number }[]; cursor: string | null };

/** An indexer with one event in each of the ledgers 1 to `ledgers`, whose value has `length` letters. Those in even ledgers
name `ACCOUNT`. */
async function indexer(t: TestContext, ledgers: number, length = 1) {
  const store = new Store(":memory:");
  const rows = Array.from({ length: ledgers }, (_, i) => ({
    row: {
      rpcId: eventId(i + 1, 1, 0, 0),
      contract: CONTRACT,
      ledger: i + 1,
      closedAt: 1_800_000_000 + i,
      txHash: "hash",
      op: 0,
      ev: 0,
      topic: "[]",
      value: JSON.stringify("x".repeat(length)),
    },
    accounts: i % 2 === 1 ? [ACCOUNT] : [],
  }));
  store.savePage(rows, endOfLedger(ledgers), ledgers);
  const server = indexerServer(store, new Set([CONTRACT])).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return (path: string) => fetch(`http://127.0.0.1:${port}${path}`);
}

/** The ledgers of all events, page by page. */
async function pagesOf(ask: (path: string) => Promise<Response>, path: string) {
  const pages: number[][] = [];
  let cursor: string | null = null;
  do {
    const res = await ask(`${path}${cursor ? `&cursor=${cursor}` : ""}`);
    const page = (await res.json()) as Page;
    pages.push(page.events.map(({ ledger }) => ledger));
    cursor = page.cursor;
  } while (cursor);
  return pages;
}

test("the pages of a range hold each event once and in order", async (t) => {
  const ask = await indexer(t, 9);
  const all = `/contracts/${CONTRACT}/events`;
  assert.deepEqual(await pagesOf(ask, `${all}?startLedger=2&endLedger=6&limit=2`), [
    [2, 3],
    [4, 5],
    [6],
  ]);
  const own = `/accounts/${ACCOUNT}${all}`;
  assert.deepEqual(await pagesOf(ask, `${own}?startLedger=3&endLedger=8&limit=10`), [[4, 6, 8]]);
});

test("a page of large events ends early, and the next one goes on behind it", async (t) => {
  const ask = await indexer(t, 5, 200 * 1024);
  const pages = await pagesOf(ask, `/contracts/${CONTRACT}/events?limit=1000`);
  assert.deepEqual(pages, [
    [1, 2, 3],
    [4, 5],
  ]);
});

test("a cursor from before the range does not widen it", async (t) => {
  const ask = await indexer(t, 5);
  const path = `/contracts/${CONTRACT}/events?startLedger=4&cursor=${endOfLedger(1)}`;
  const { events } = (await (await ask(path)).json()) as Page;
  assert.deepEqual(
    events.map(({ ledger }) => ledger),
    [4, 5],
  );
});

test("a range that is not stored completely is refused", async (t) => {
  const ask = await indexer(t, 5);
  assert.equal((await ask(`/contracts/${CONTRACT}/events?endLedger=6`)).status, 503);
  assert.equal((await ask(`/contracts/${ACCOUNT}/events`)).status, 404);
});
