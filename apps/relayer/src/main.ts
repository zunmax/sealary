/** Sends what people signed and pays the network fees, so employees need no XLM. A paid salary pays for its employee's account
and first transactions, and the rest pays Sealary in USDC. It also keeps the waiting keys of people who did not join yet. They
read salaries and cannot move money. Its wallets, which Friendbot funds and whose keys exist only in memory, just send. */
import { SealaryClient, readSalaryLog, type LogPosition } from "@sealary/sdk";
import { xdr } from "@stellar/stellar-sdk";
import { fundedSigner } from "service-kit/funded-signer";

import { DB_PATH, HOST, INDEXER_URL, PORT, ROUND_SECONDS, WALLETS } from "./config";
import { KeyHandOver } from "./key-hand-over";
import { OWN_SITE, Sender } from "./sender";
import { relayerServer } from "./server";
import { Store } from "./store";

/** How often it looks for people who joined without the relayer, and whether a round is due. */
const HAND_OVER_EVERY_MS = 30_000;

const client = new SealaryClient();
const store = new Store(DB_PATH);
const wallets = await Promise.all(
  Array.from({ length: WALLETS }, () => fundedSigner(client.network)),
);
const sender = new Sender(client, wallets);
const outside = {
  readLog: (position: LogPosition) => readSalaryLog({ client, indexerUrl: INDEXER_URL }, position),
  publish: (sealed: Uint8Array, onSend: () => void) =>
    sender.callToken("pass_keys", [xdr.ScVal.scvBytes(sealed)], OWN_SITE, onSend),
};
const handOver = new KeyHandOver(client, store, outside, ROUND_SECONDS);

async function handOverAgain(): Promise<void> {
  await handOver.run();
  setTimeout(() => void handOverAgain(), HAND_OVER_EVERY_MS);
}

const server = relayerServer(client, store, sender, handOver);
server.listen(PORT, HOST, () => {
  console.log(`relayer: sending from ${wallets.length} wallets on http://${HOST}:${PORT}`);
});
void handOverAgain();

/** Whoever waits for a transaction still gets the answer before the relayer ends. The web server in front keeps its
connections open, and it could send more requests over them. */
process.once("SIGTERM", () => {
  server.close(() => void handOver.finished().then(() => process.exit()));
  setInterval(() => server.closeIdleConnections(), 100);
});
