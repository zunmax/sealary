/** The indexer catches up with the chain, returns exactly the RPC's events decoded identically, refuses a range it has not
indexed yet, and reports the same ledger close times as the RPC. */
import { IndexerClient, fetchEvents } from "stellar-confidential-token-sdk";
import { closeTimes, stampTimes } from "@sealary/sdk";
import type { Accounts } from "./accounts";
import type { ActivityHistory } from "./activity";
import { check } from "./checks";
import type { World } from "./setup";

export async function verifyIndexer(world: World, ctx: Accounts & ActivityHistory): Promise<void> {
  const { client, history, indexerUrl, token } = world;
  const { fromLedger, eLog } = ctx;

  console.log("\nindexer:");
  const head = await client.latestLedger();
  const indexer = new IndexerClient({ baseUrl: indexerUrl });
  const deadline = Date.now() + 120_000;
  while ((await indexer.health()).latestSyncedLedger < head && Date.now() < deadline)
    await new Promise((r) => setTimeout(r, 2000));
  check(
    "the indexer caught up with the chain",
    (await indexer.health()).latestSyncedLedger >= head,
  );
  const json = (v: unknown) =>
    JSON.stringify(v, (_k, x: unknown) => (typeof x === "bigint" ? `${x}n` : x));
  const fromIndexer = await indexer.fetchEvents({
    contractId: token,
    startLedger: fromLedger,
    endLedger: head,
  });
  const fromRpc = (await fetchEvents(client, { startLedger: fromLedger })).events.filter(
    (ev) => ev.ledger <= head,
  );
  check(
    "the indexer returns exactly the RPC's events, decoded identically",
    fromIndexer.events.length === fromRpc.length && json(fromIndexer.events) === json(fromRpc),
    `${fromIndexer.events.length} vs ${fromRpc.length}`,
  );
  const unsynced = await fetch(
    new URL(`contracts/${token}/events?endLedger=${head + 100_000}`, `${history.indexerUrl}/`),
  );
  check("the indexer refuses a range it has not indexed yet", unsynced.status === 503);
  const viaIndexer = eLog.entries.map((a) => ({ ...a, at: null as number | null }));
  await stampTimes(history, viaIndexer);
  const viaRpc = await closeTimes(
    client,
    eLog.entries.map((a) => a.txHash),
  );
  const timeMismatches = viaIndexer.filter((a) => a.at === null || a.at !== viaRpc.get(a.txHash));
  check(
    "close times from the indexer match the RPC's",
    timeMismatches.length === 0,
    timeMismatches
      .map((a) => `ledger ${a.ledger}: indexer ${a.at}, rpc ${viaRpc.get(a.txHash)}`)
      .join("; "),
  );
}
