import { rpc } from "@stellar/stellar-sdk";
import deployment from "@sealary/sdk/deployments/testnet.json" with { type: "json" };
import { reasonOf } from "service-kit/reason";

import { DB_PATH, HOST, PORT, RPC_URL } from "./config";
import { EventFilter } from "./event-filter";
import { catchUp } from "./ingest";
import { indexerServer } from "./server";
import { Store } from "./store";

const POLL_MS = 5_000;
const RPC_TIMEOUT_MS = 30_000;

const store = new Store(DB_PATH);
const server = new rpc.Server(RPC_URL);
/** `rpc.Server` ignores a `timeout` option; without this a stalled request would stop polling for good. */
server.httpClient.defaults.timeout = RPC_TIMEOUT_MS;
const { token, underlying: usdc, treasury } = deployment;
const filter = new EventFilter(token, { usdc, treasury });

async function poll(): Promise<void> {
  try {
    await catchUp(server, store, filter, deployment.fromLedger);
  } catch (e) {
    console.error(`indexer: sync failed, retrying: ${reasonOf(e)}`);
  }
  setTimeout(() => void poll(), POLL_MS);
}

indexerServer(store, new Set([token, usdc])).listen(PORT, HOST, () => {
  console.log(`indexer: serving token ${token} on http://${HOST}:${PORT}`);
  void poll();
});
